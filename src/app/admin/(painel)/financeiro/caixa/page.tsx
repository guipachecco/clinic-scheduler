import type { Metadata, Route } from "next";
import Link from "next/link";

import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { requireModule } from "@/modules/auth/session";
import { type CashEntry, isIncome, listCash } from "@/modules/finance/reports";
import { CLINIC_TIME_ZONE, todayLocal } from "@/modules/schedule/time";

import { DateBlock } from "../../date-block";
import { ReverseReceiptButton } from "../receipt-forms";
import {
  dayDate,
  EntryRow,
  FinanceTabs,
  money,
  MonthNav,
  monthRange,
  PageTitle,
  signedMoney,
} from "../ui";

export const metadata: Metadata = { title: "Caixa" };

const weekday = new Intl.DateTimeFormat("pt-BR", {
  timeZone: CLINIC_TIME_ZONE,
  weekday: "long",
});

const sum = (entries: CashEntry[]) =>
  entries.reduce((total, e) => total + e.amountCents, 0);

// Money in and out of a month. A payment counts on the day it came in; a
// reversal or a cancelled expense counts on the day it was made, so past
// months never change.
export default async function CashPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const { clinicId } = await requireModule("finance");
  const { mes } = await searchParams;
  const month = monthRange(mes, todayLocal());
  const entries = await listCash(clinicId, month);

  const today = todayLocal();
  // Same rule as the Resumo: a reversal takes from what came in, a cancelled
  // expense from what went out.
  const incoming = entries.filter(isIncome);
  const inCents = sum(incoming);
  const outCents = 0 - sum(entries.filter((e) => !isIncome(e)));
  const byMethod = new Map<string, number>();
  for (const e of incoming)
    byMethod.set(
      e.methodName,
      (byMethod.get(e.methodName) ?? 0) + e.amountCents,
    );
  // Latest day first.
  const byDay = new Map<string, CashEntry[]>();
  for (const e of entries.toReversed())
    byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);

  return (
    <div className="grid max-w-5xl gap-6">
      <PageTitle title="Caixa">
        <Button asChild>
          <Link href="/admin/financeiro/entradas/nova">Nova entrada</Link>
        </Button>
      </PageTitle>
      <FinanceTabs current="/admin/financeiro/caixa" />
      <MonthNav path="/admin/financeiro/caixa" month={month} />

      <div className="grid gap-4 rounded-3xl border bg-card p-5 md:p-6">
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            ["Entrou", money(inCents)],
            ["Saiu", money(outCents)],
            ["Sobrou", money(inCents - outCents)],
          ].map(([label, value]) => (
            <div
              key={label}
              className="flex items-baseline justify-between gap-3 sm:grid"
            >
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-heading text-xl font-extrabold tabular-nums md:text-2xl">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {byMethod.size > 0 ? (
          <p className="border-t pt-4 text-sm text-muted-foreground">
            Entrou por{" "}
            {[...byMethod.entries()]
              .map(([name, cents]) => `${name}: ${money(cents)}`)
              .join(" · ")}
          </p>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <p className="text-muted-foreground">Nenhum lançamento neste mês.</p>
      ) : (
        <div className="grid gap-2">
          {[...byDay.entries()].map(([date, items], index) => (
            <details
              key={date}
              open={index === 0}
              className="group/day rounded-2xl border bg-card"
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-3 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring sm:px-4 [&::-webkit-details-marker]:hidden">
                <DateBlock date={dayDate(date)} />
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold first-letter:uppercase">
                    {date === today ? "Hoje" : weekday.format(dayDate(date))}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {items.length === 1
                      ? "1 lançamento"
                      : `${items.length} lançamentos`}
                  </span>
                </span>
                <span className="font-heading text-lg font-extrabold tabular-nums">
                  {money(sum(items))}
                </span>
                <Icon
                  name="chevronRight"
                  className="size-5 shrink-0 text-muted-foreground transition-transform group-open/day:rotate-90"
                />
              </summary>
              <ul className="divide-y border-t px-3 sm:px-4">
                {items.map((e) => (
                  <li key={`${e.kind}-${e.id}`}>
                    <EntryRow
                      title={
                        e.saleId &&
                        (e.kind === "payment" || e.kind === "reversal") ? (
                          <Link
                            href={
                              `/admin/financeiro/vendas/${e.saleId}` as Route
                            }
                            className="underline underline-offset-2"
                          >
                            {e.label}
                          </Link>
                        ) : (
                          e.label
                        )
                      }
                      subtitle={`${e.methodName}${e.backdated ? " · lançado depois" : ""}`}
                      amount={signedMoney(e.amountCents)}
                      tone={e.amountCents < 0 ? "out" : "default"}
                      action={
                        e.canReverse ? (
                          <ReverseReceiptButton receiptId={e.id} />
                        ) : undefined
                      }
                    />
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
