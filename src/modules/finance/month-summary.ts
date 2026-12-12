import "server-only";

import { sql } from "drizzle-orm";

import { inClinic, platformDb } from "@/db/client";
import { listCash } from "@/modules/finance/reports";
import { recoveredThisMonth } from "@/modules/patients/returns";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

import {
  changePct,
  incomeLinesFrom,
  roundPercents,
  splitPayment,
} from "./month-summary-rules";

// The owner's "Resumo do mês" (design 2026-12-11). Money in and out follow
// listCash exactly, so the summary never disagrees with the Caixa. Months are
// in São Paulo time, like the rest of the Financeiro.

const tz = CLINIC_TIME_ZONE;

export type MonthRange = { month: string; from: string; to: string };

export type MonthSummary = {
  inCents: number;
  outCents: number;
  balanceCents: number;
  changeVsPrevPct: number | null;
  incomeLines: { label: string; cents: number; pct: number | null }[];
  expenseLines: { label: string; cents: number }[];
  byMethod: { methodName: string; pct: number }[];
  remindersSent: number;
  recovered: { count: number; cents: number };
  depositCents: number;
  rates: {
    appointments: number;
    avgTicketCents: number | null;
    noShowRate: number | null;
    returnRate: number | null;
  };
  flags: {
    depositOn: boolean;
    anyServiceWithReturn: boolean;
    remindersOn: boolean;
  };
};

const OTHER_RECEIPTS = "Outros recebimentos";
const PRODUCTS = "Produtos";

function moneyTotals(entries: Awaited<ReturnType<typeof listCash>>) {
  const incoming = entries.filter(
    (e) =>
      e.kind === "payment" ||
      e.kind === "reversal" ||
      e.kind === "receipt" ||
      e.kind === "receipt_reversal",
  );
  const inCents = incoming.reduce((s, e) => s + e.amountCents, 0);
  const outCents = entries
    .filter((e) => e.kind === "expense" || e.kind === "expense_cancellation")
    .reduce((s, e) => s - e.amountCents, 0);
  return { incoming, inCents, outCents };
}

// Where the money came from: a receipt by its appointment's service, an
// installment payment split over its sale's items (or its own item, for "por
// sessão"), products in one line. Reversals take from the same line.
async function incomeByLine(clinicId: string, range: MonthRange) {
  const rows = await inClinic(clinicId, (tx) =>
    tx.execute<{
      kind: "receipt" | "payment";
      cents: number;
      label: string | null;
      sale_id: string | null;
      item_id: string | null;
    }>(sql`
      select 'receipt' as kind, r.amount_cents as cents, a.service_name as label,
        null::uuid as sale_id, null::uuid as item_id
      from receipts r left join appointments a on a.id = r.appointment_id
      where r.clinic_id = ${clinicId}
        and r.received_on >= ${range.from}::date and r.received_on < ${range.to}::date
      union all
      select 'receipt', -r.amount_cents, a.service_name, null, null
      from receipts r left join appointments a on a.id = r.appointment_id
      where r.clinic_id = ${clinicId} and r.reversed_at is not null
        and (r.reversed_at at time zone ${tz})::date >= ${range.from}::date
        and (r.reversed_at at time zone ${tz})::date < ${range.to}::date
      union all
      select 'payment', p.amount_cents, null, i.sale_id, i.sale_item_id
      from payments p join installments i on i.id = p.installment_id
      where p.clinic_id = ${clinicId}
        and p.paid_on >= ${range.from}::date and p.paid_on < ${range.to}::date
      union all
      select 'payment', -p.amount_cents, null, i.sale_id, i.sale_item_id
      from payments p join installments i on i.id = p.installment_id
      where p.clinic_id = ${clinicId} and p.reversed_at is not null
        and (p.reversed_at at time zone ${tz})::date >= ${range.from}::date
        and (p.reversed_at at time zone ${tz})::date < ${range.to}::date
    `),
  );
  const saleIds = [
    ...new Set(rows.rows.map((r) => r.sale_id).filter((id) => id !== null)),
  ];
  const items = new Map<
    string,
    { id: string; label: string; cents: number }[]
  >();
  if (saleIds.length > 0) {
    const itemRows = await inClinic(clinicId, (tx) =>
      tx.execute<{
        id: string;
        sale_id: string;
        label: string;
        cents: number;
      }>(sql`
        select id, sale_id,
          case when product_id is null then service_name else ${PRODUCTS} end as label,
          total_cents as cents
        from sale_items
        where clinic_id = ${clinicId}
          and sale_id in (${sql.join(
            saleIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
        order by sort_order, id
      `),
    );
    for (const row of itemRows.rows) {
      const list = items.get(row.sale_id) ?? [];
      list.push({ id: row.id, label: row.label, cents: Number(row.cents) });
      items.set(row.sale_id, list);
    }
  }
  const lines = new Map<string, number>();
  const add = (label: string, cents: number) =>
    lines.set(label, (lines.get(label) ?? 0) + cents);
  for (const row of rows.rows) {
    const cents = Number(row.cents);
    if (row.kind === "receipt") {
      add(row.label ?? OTHER_RECEIPTS, cents);
      continue;
    }
    const saleItems = items.get(row.sale_id!) ?? [];
    const own = saleItems.find((item) => item.id === row.item_id);
    const parts = own
      ? [{ label: own.label, cents }]
      : splitPayment(cents, saleItems);
    if (parts.length === 0) add(OTHER_RECEIPTS, cents);
    for (const part of parts) add(part.label, part.cents);
  }
  return incomeLinesFrom(
    [...lines.entries()].map(([label, cents]) => ({ label, cents })),
  );
}

async function expenseByCategory(clinicId: string, range: MonthRange) {
  const result = await inClinic(clinicId, (tx) =>
    tx.execute<{ label: string; cents: number }>(sql`
      select label, sum(cents)::int as cents from (
        select c.name as label, e.amount_cents as cents
        from expenses e join expense_categories c on c.id = e.category_id
        where e.clinic_id = ${clinicId}
          and e.spent_on >= ${range.from}::date and e.spent_on < ${range.to}::date
        union all
        select c.name, -e.amount_cents
        from expenses e join expense_categories c on c.id = e.category_id
        where e.clinic_id = ${clinicId} and e.cancelled_at is not null
          and (e.cancelled_at at time zone ${tz})::date >= ${range.from}::date
          and (e.cancelled_at at time zone ${tz})::date < ${range.to}::date
      ) spent
      group by label
      having sum(cents) > 0
      order by sum(cents) desc, label
    `),
  );
  return result.rows.map((r) => ({ label: r.label, cents: Number(r.cents) }));
}

// The month's visits, deposits and switches, all from the clinic's own rows.
async function clinicFacts(clinicId: string, range: MonthRange) {
  return inClinic(clinicId, async (tx) => {
    const result = await tx.execute<{
      completed: number;
      no_show: number;
      seen: number;
      returning: number;
      deposit_cents: number;
      deposit_on: boolean;
      any_return: boolean;
      reminders_on: boolean;
    }>(sql`
      with b as (
        select (${range.from}::date)::timestamp at time zone ${tz} as t0,
               (${range.to}::date)::timestamp at time zone ${tz} as t1
      ),
      month_visits as (
        select a.patient_id, a.status from appointments a, b
        where a.clinic_id = ${clinicId}
          and a.starts_at >= b.t0 and a.starts_at < b.t1
          and a.status in ('completed', 'no_show')
      ),
      seen as (
        select distinct patient_id from month_visits where status = 'completed'
      )
      select
        (select count(*) from month_visits where status = 'completed')::int as completed,
        (select count(*) from month_visits where status = 'no_show')::int as no_show,
        (select count(*) from seen)::int as seen,
        (select count(*) from seen s, b where exists (
          select 1 from appointments prev
          where prev.clinic_id = ${clinicId} and prev.patient_id = s.patient_id
            and prev.status = 'completed' and prev.starts_at < b.t0
        ))::int as returning,
        coalesce((select sum(d.amount_cents) from asaas_deposits d
          join payments p on p.id = d.payment_id
          where d.clinic_id = ${clinicId} and d.status in ('paid', 'kept')
            and p.paid_on >= ${range.from}::date and p.paid_on < ${range.to}::date
        ), 0)::int as deposit_cents,
        exists (select 1 from asaas_accounts aa where aa.clinic_id = ${clinicId}
          and aa.status = 'approved' and aa.deposit_enabled) as deposit_on,
        exists (select 1 from services s where s.clinic_id = ${clinicId}
          and s.is_active and s.return_after_days is not null) as any_return,
        (select c.whatsapp_reminders_enabled from clinics c
          where c.id = ${clinicId}) as reminders_on
    `);
    return result.rows[0]!;
  });
}

// Only the count leaves app_platform: whatsapp_messages is not the panel's.
async function remindersSent(clinicId: string, range: MonthRange) {
  const result = await platformDb.execute<{ sent: number }>(sql`
    select count(*)::int as sent from whatsapp_messages
    where clinic_id = ${clinicId} and kind = 'reminder' and ok
      and created_at >= (${range.from}::date)::timestamp at time zone ${tz}
      and created_at < (${range.to}::date)::timestamp at time zone ${tz}
  `);
  return Number(result.rows[0]?.sent ?? 0);
}

export async function getMonthSummary(
  clinicId: string,
  range: MonthRange,
  prev: { from: string; to: string },
): Promise<MonthSummary> {
  const [cash, prevCash, incomeLines, expenseLines, facts, sent, recovered] =
    await Promise.all([
      listCash(clinicId, range),
      listCash(clinicId, prev),
      incomeByLine(clinicId, range),
      expenseByCategory(clinicId, range),
      clinicFacts(clinicId, range),
      remindersSent(clinicId, range),
      // shortcut: recoveredThisMonth finds the month in the clinic's own time
      // zone; the 15th keeps it inside the right month for any Brazilian zone.
      recoveredThisMonth(clinicId, new Date(`${range.month}-15T12:00:00Z`)),
    ]);
  const { incoming, inCents, outCents } = moneyTotals(cash);
  const methods = new Map<string, number>();
  for (const e of incoming)
    methods.set(e.methodName, (methods.get(e.methodName) ?? 0) + e.amountCents);
  const methodList = [...methods.entries()]
    .filter(([, cents]) => cents > 0)
    .sort((a, b) => b[1] - a[1]);
  const methodPcts = roundPercents(methodList.map(([, cents]) => cents));
  const completed = Number(facts.completed);
  const noShow = Number(facts.no_show);
  const seen = Number(facts.seen);
  return {
    inCents,
    outCents,
    balanceCents: inCents - outCents,
    changeVsPrevPct: changePct(inCents, moneyTotals(prevCash).inCents),
    incomeLines,
    expenseLines,
    byMethod: methodList.map(([methodName], i) => ({
      methodName,
      pct: methodPcts[i]!,
    })),
    remindersSent: sent,
    recovered,
    depositCents: Number(facts.deposit_cents),
    rates: {
      appointments: completed + noShow,
      avgTicketCents:
        completed > 0 && inCents > 0 ? Math.round(inCents / completed) : null,
      noShowRate: completed + noShow > 0 ? noShow / (completed + noShow) : null,
      returnRate: seen > 0 ? Number(facts.returning) / seen : null,
    },
    flags: {
      depositOn: facts.deposit_on,
      anyServiceWithReturn: facts.any_return,
      remindersOn: facts.reminders_on,
    },
  };
}
