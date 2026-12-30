import type { Metadata, Route } from "next";
import Link from "next/link";

import { requireSales } from "@/modules/auth/session";
import { listReceivables } from "@/modules/finance/reports";
import { listPaymentMethods } from "@/modules/finance/sales";
import { todayLocal } from "@/modules/schedule/time";

import { DateBlock } from "../../date-block";
import { dayDate, FinanceTabs, money, PageTitle, StateBadge } from "../ui";
import { PaymentForm } from "../vendas/[id]/sale-forms";

export const metadata: Metadata = { title: "A receber" };

export default async function ReceivablesPage() {
  const { clinicId } = await requireSales();
  const today = todayLocal();
  const [receivables, methods] = await Promise.all([
    listReceivables(clinicId, today),
    listPaymentMethods(clinicId),
  ]);
  const dated = receivables.filter((r) => r.dueDate !== null);
  const undated = receivables.filter((r) => r.dueDate === null);

  const list = (items: typeof receivables) => (
    <ul className="divide-y rounded-2xl border bg-card px-3 sm:px-4">
      {items.map((r) => (
        <li
          key={r.installmentId}
          className="flex flex-wrap items-center gap-3 py-3"
        >
          {r.dueDate ? <DateBlock date={dayDate(r.dueDate)} /> : null}
          <Link
            href={`/admin/financeiro/vendas/${r.saleId}` as Route}
            className="grid min-w-0 flex-1 underline-offset-2 hover:underline"
          >
            <span className="font-semibold break-words">{r.patientName}</span>
            <span className="text-sm text-muted-foreground">
              Parcela {r.number}
            </span>
          </Link>
          <span className="grid justify-items-end gap-1">
            <span className="font-semibold tabular-nums">
              {money(r.outstandingCents)}
            </span>
            {r.state === "open" ? null : <StateBadge state={r.state} />}
          </span>
          <div className="flex w-full justify-end sm:w-auto sm:has-[form]:w-full">
            <PaymentForm
              installmentId={r.installmentId}
              outstandingCents={r.outstandingCents}
              methods={methods}
              today={today}
            />
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="grid max-w-5xl gap-6">
      <PageTitle title="A receber" />
      <FinanceTabs current="/admin/financeiro/receber" />
      <section aria-labelledby="com-vencimento" className="grid gap-3">
        <h2 id="com-vencimento" className="font-heading text-lg font-bold">
          Com vencimento
        </h2>
        {dated.length === 0 ? (
          <p className="text-muted-foreground">Nada em aberto.</p>
        ) : (
          list(dated)
        )}
      </section>
      {undated.length > 0 ? (
        <section aria-labelledby="sem-data" className="grid gap-3">
          <h2 id="sem-data" className="font-heading text-lg font-bold">
            Sessões ainda não agendadas
          </h2>
          <p className="text-sm text-muted-foreground">
            Parcelas por sessão. Ganham vencimento quando a sessão é agendada.
          </p>
          {list(undated)}
        </section>
      ) : null}
    </div>
  );
}
