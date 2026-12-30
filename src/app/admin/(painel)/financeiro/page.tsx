import type { Metadata, Route } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { requireModule, salesActive } from "@/modules/auth/session";
import { openInstallmentsShown } from "@/modules/finance/open-installments";
import { financeSummary, listReceivables } from "@/modules/finance/reports";
import { todayLocal } from "@/modules/schedule/time";

import { DateBlock } from "../date-block";
import { MonthChart } from "./month-chart";
import {
  dayDate,
  FinanceTabs,
  money,
  MoneyHero,
  monthRange,
  PageTitle,
  StateBadge,
} from "./ui";

export const metadata: Metadata = { title: "Financeiro" };

// Between 0 and 100: a reversal can leave a method below zero.
const share = (cents: number, total: number) =>
  total > 0 ? Math.min(100, Math.max(0, (cents / total) * 100)) : 0;

export default async function FinancePage() {
  const ctx = await requireModule("finance");
  const { clinicId } = ctx;
  const salesOn = salesActive(ctx);
  const today = todayLocal();
  const month = monthRange(undefined, today);
  const [summary, receivables] = await Promise.all([
    financeSummary(clinicId, { today, month }),
    listReceivables(clinicId, today),
  ]);
  const next = openInstallmentsShown(receivables, salesOn);
  const owed =
    summary.receivableDatedCents + summary.receivableUnscheduledCents;

  return (
    <div className="grid max-w-5xl gap-6">
      <PageTitle title="Financeiro">
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/admin/financeiro/entradas/nova">Nova entrada</Link>
          </Button>
          {salesOn ? (
            <Button asChild variant="outline">
              <Link href="/admin/financeiro/orcamentos/novo">
                Novo orçamento
              </Link>
            </Button>
          ) : null}
        </div>
      </PageTitle>
      <FinanceTabs current="/admin/financeiro" />

      <MoneyHero
        label={`Sobrou em ${month.label.split(" ")[0]}`}
        value={money(summary.balanceMonthCents)}
        details={[
          { label: "Entrou", value: money(summary.receivedMonthCents) },
          { label: "Saiu", value: money(summary.spentMonthCents) },
          { label: "Entrou hoje", value: money(summary.receivedTodayCents) },
        ]}
      >
        <MonthChart byDay={summary.receivedMonthByDay} today={today} />
      </MoneyHero>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section
          aria-labelledby="para-receber"
          className="grid gap-4 rounded-3xl border bg-card p-5 md:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="para-receber" className="font-heading text-lg font-bold">
              Para receber
            </h2>
            {salesOn && next.length > 0 ? (
              <Link
                href="/admin/financeiro/receber"
                className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline dark:text-foreground"
              >
                Ver todas
              </Link>
            ) : null}
          </div>
          {owed > 0 ? (
            <div className="grid gap-1">
              <p className="font-heading text-3xl font-extrabold tabular-nums">
                {money(owed)}
              </p>
              {summary.overdueCount > 0 ? (
                <p className="font-semibold text-destructive">
                  {money(summary.overdueCents)} em atraso (
                  {summary.overdueCount === 1
                    ? "1 parcela"
                    : `${summary.overdueCount} parcelas`}
                  )
                </p>
              ) : null}
              {summary.receivableUnscheduledCents > 0 ? (
                <p className="text-sm text-muted-foreground">
                  {money(summary.receivableUnscheduledCents)} são de sessões
                  ainda não agendadas
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-muted-foreground">Ninguém te deve nada.</p>
          )}
          {next.length > 0 ? (
            <ul className="divide-y border-t">
              {next.map((r) => (
                <li key={r.installmentId}>
                  <Link
                    href={`/admin/financeiro/vendas/${r.saleId}` as Route}
                    className="flex items-center gap-3 rounded-lg py-3 hover:bg-muted/50"
                  >
                    {r.dueDate ? <DateBlock date={dayDate(r.dueDate)} /> : null}
                    <span className="grid min-w-0 flex-1">
                      <span className="font-semibold break-words">
                        {r.patientName}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        Parcela {r.number}
                        {r.dueDate ? "" : " · sem data"}
                      </span>
                    </span>
                    <span className="grid justify-items-end gap-1">
                      <span className="font-semibold tabular-nums">
                        {money(r.outstandingCents)}
                      </span>
                      {r.state === "open" ? null : (
                        <StateBadge state={r.state} />
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section
          aria-labelledby="como-entrou"
          className="grid gap-4 rounded-3xl border bg-card p-5 md:p-6"
        >
          <h2 id="como-entrou" className="font-heading text-lg font-bold">
            Como entrou
          </h2>
          {summary.receivedMonthByMethod.length > 0 ? (
            <ul className="grid gap-4">
              {summary.receivedMonthByMethod
                .toSorted((a, b) => b.amountCents - a.amountCents)
                .map((m) => (
                  <li key={m.methodName} className="grid gap-1.5">
                    <span className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">
                        {m.methodName}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {money(m.amountCents)}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-2.5 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="block h-full rounded-full bg-[#5b2ee0] dark:bg-[#8b6cf0]"
                        style={{
                          width: `${share(m.amountCents, summary.receivedMonthCents)}%`,
                        }}
                      />
                    </span>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Nada entrou neste mês.</p>
          )}
          <Button asChild variant="outline">
            <Link href="/admin/financeiro/mes">Ver resumo do mês</Link>
          </Button>
        </section>
      </div>
    </div>
  );
}
