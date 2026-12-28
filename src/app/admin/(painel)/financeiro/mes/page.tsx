import type { Metadata, Route } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { requireModule } from "@/modules/auth/session";
import { BUSINESS_TYPE_LABELS } from "@/modules/business-type/vocabulary";
import { getMonthSummary } from "@/modules/finance/month-summary";
import { pickTip } from "@/modules/finance/month-summary-rules";
import { getBenchmarks } from "@/modules/platform/benchmarks";
import { todayLocal } from "@/modules/schedule/time";

import {
  FinanceTabs,
  HighlightStat,
  money,
  monthRange,
  PageTitle,
} from "../ui";

export const metadata: Metadata = { title: "Resumo do mês" };

// A clinic's rates join the comparison from this many visits in the month.
const MIN_VISITS = 10;

const percent = (rate: number) => `${Math.round(rate * 100)}%`;

function monthName(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("pt-BR", {
    month: "long",
    timeZone: "UTC",
  });
}

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid content-start gap-3 rounded-2xl border bg-card p-5 shadow-sm md:p-6">
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

// "Resumo do mês" (design 2026-12-11): where the month's money came from and
// went, what Zemana did, and an anonymous comparison with businesses of the
// same type. A block with no data is left out.
export default async function MonthSummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const { clinicId, clinic } = await requireModule("finance");
  const { mes } = await searchParams;
  const today = todayLocal();
  const current = today.slice(0, 7);
  const asked = monthRange(mes, today);
  // Never after the current month.
  const month = asked.month > current ? monthRange(undefined, today) : asked;
  const prev = monthRange(month.prev, today);
  const isCurrent = month.month === current;

  const [summary, averages] = await Promise.all([
    getMonthSummary(clinicId, month, prev),
    clinic.businessType === "other"
      ? Promise.resolve(null)
      : getBenchmarks(clinicId, clinic.businessType, month.month),
  ]);
  const { rates } = summary;
  const compare = averages !== null && rates.appointments >= MIN_VISITS;
  const tip = pickTip({
    noShowRate: rates.noShowRate,
    returnRate: rates.returnRate,
    averages: compare ? averages.values : {},
    ...summary.flags,
  });

  const comparisons = compare
    ? [
        {
          label: "Valor médio por atendimento",
          mine: rates.avgTicketCents,
          avg: averages.values.avg_ticket_cents,
          show: (v: number) => money(v),
          higherIsBetter: true,
        },
        {
          label: "Clientes que faltaram",
          mine: rates.noShowRate,
          avg: averages.values.no_show_rate,
          show: percent,
          higherIsBetter: false,
        },
        {
          label: "Clientes que voltaram",
          mine: rates.returnRate,
          avg: averages.values.return_rate,
          show: percent,
          higherIsBetter: true,
        },
      ].filter(
        (row): row is typeof row & { mine: number; avg: number } =>
          row.mine !== null && row.avg !== undefined,
      )
    : [];

  const zemana = [
    summary.remindersSent > 0
      ? `${summary.remindersSent} ${summary.remindersSent === 1 ? "lembrete enviado" : "lembretes enviados"} pelo WhatsApp`
      : null,
    summary.recovered.count > 0
      ? `${summary.recovered.count} ${summary.recovered.count === 1 ? "cliente que sumiu voltou" : "clientes que sumiram voltaram"} depois do seu contato (${money(summary.recovered.cents)} estimado)`
      : null,
    summary.depositCents > 0
      ? `Do que entrou, ${money(summary.depositCents)} veio de sinal por Pix, pago antes do atendimento`
      : null,
  ].filter((line) => line !== null);

  return (
    <div className="grid max-w-5xl gap-6">
      <PageTitle title="Resumo do mês" />
      <FinanceTabs current="/admin/financeiro/mes" />

      <nav aria-label="Mês" className="flex flex-wrap items-center gap-3">
        <Link
          href={`/admin/financeiro/mes?mes=${month.prev}` as Route}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          ← Mês anterior
        </Link>
        <p className="font-medium first-letter:uppercase">{month.label}</p>
        {isCurrent ? null : (
          <Link
            href={`/admin/financeiro/mes?mes=${month.next}` as Route}
            className="rounded-lg border px-3 py-2 text-sm"
          >
            Próximo mês →
          </Link>
        )}
      </nav>
      {isCurrent ? (
        <p className="text-sm text-muted-foreground">
          Mês em andamento: os números ainda vão mudar até o fim do mês.
        </p>
      ) : null}

      <HighlightStat
        label="Sobrou"
        value={money(summary.balanceCents)}
        details={[
          { label: "Entrou", value: money(summary.inCents) },
          { label: "Saiu", value: money(summary.outCents) },
          ...(summary.changeVsPrevPct === null
            ? []
            : [
                {
                  label: `Entrou em relação a ${monthName(month.prev)}`,
                  value: `${summary.changeVsPrevPct > 0 ? "+" : ""}${summary.changeVsPrevPct}%`,
                },
              ]),
        ]}
      />

      <div className="grid gap-4 md:grid-cols-2">
        {summary.incomeLines.length > 0 ? (
          <Card title="De onde entrou">
            <ul className="grid gap-2">
              {summary.incomeLines.map((line) => (
                <li key={line.label} className="grid gap-1">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="min-w-0 break-words">{line.label}</span>
                    <span className="shrink-0 tabular-nums">
                      {money(line.cents)}
                      {line.pct === null ? "" : ` · ${line.pct}%`}
                    </span>
                  </div>
                  {line.pct === null ? null : (
                    <div
                      className="h-2 rounded-full bg-muted"
                      aria-hidden="true"
                    >
                      <div
                        className="h-2 rounded-full bg-primary"
                        style={{ width: `${line.pct}%` }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {summary.byMethod.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                {summary.byMethod
                  .map((m) => `${m.methodName} ${m.pct}%`)
                  .join(" · ")}
              </p>
            ) : null}
          </Card>
        ) : null}

        {summary.expenseLines.length > 0 ? (
          <Card title="Para onde saiu">
            <ul className="grid gap-2">
              {summary.expenseLines.map((line) => (
                <li
                  key={line.label}
                  className="flex justify-between gap-3 text-sm"
                >
                  <span className="min-w-0 break-words">{line.label}</span>
                  <span className="shrink-0 tabular-nums">
                    {money(line.cents)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      {summary.incomeLines.length === 0 && summary.expenseLines.length === 0 ? (
        <p className="text-muted-foreground">
          Nenhum dinheiro lançado neste mês.
        </p>
      ) : null}

      {zemana.length > 0 ? (
        <Card title="O que a Zemana fez por você">
          <ul className="grid list-disc gap-1 pl-5 text-sm">
            {zemana.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      {comparisons.length > 0 && averages ? (
        <Card
          title={`Você e outros negócios de ${BUSINESS_TYPE_LABELS[clinic.businessType]}`}
        >
          <p className="text-sm text-muted-foreground">
            Sem nomes: média de 5 ou mais negócios, comparada com a de{" "}
            {monthName(averages.month)}.
            {isCurrent ? " Os seus números ainda são do mês em andamento." : ""}
          </p>
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">
                  <span className="sr-only">Indicador</span>
                </th>
                <th className="py-1 text-right font-medium">Você</th>
                <th className="py-1 text-right font-medium">Média</th>
              </tr>
            </thead>
            <tbody>
              {comparisons.map((row) => {
                const same = Math.abs(row.mine - row.avg) < 1e-9;
                const better = row.higherIsBetter
                  ? row.mine > row.avg
                  : row.mine < row.avg;
                return (
                  <tr key={row.label} className="border-t">
                    <td className="py-2">{row.label}</td>
                    <td className="py-2 text-right tabular-nums">
                      {row.show(row.mine)}{" "}
                      {same ? null : (
                        <span
                          className={
                            better ? "text-primary" : "text-destructive"
                          }
                        >
                          {better ? "▲ melhor" : "▼ pior"}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {row.show(row.avg)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      ) : null}

      {tip ? (
        <section className="grid gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-5 md:p-6">
          <h2 className="font-heading text-lg font-semibold">Dica do mês</h2>
          <p className="text-sm">{tip.text}</p>
          <div>
            <Button asChild>
              <Link href={tip.href}>{tip.action}</Link>
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
