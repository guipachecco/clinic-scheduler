import { DateTime } from "luxon";
import type { Metadata, Route } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { requireRoot } from "@/modules/auth/session";
import { listClinicSetup } from "@/modules/clinics/clinics";
import {
  clinicMargins,
  MESSAGE_COST_CENTS,
  setupScore,
  setupSteps,
} from "@/modules/platform/insights";
import { incomeByClinic } from "@/modules/platform/ledger";
import { messageTotals } from "@/modules/platform/message-log";
import { getClinicUsage } from "@/modules/platform/monitoring";
import { formatCents } from "@/modules/services/fields";

export const metadata: Metadata = { title: "Desempenho das clínicas" };

const ZONE = "America/Sao_Paulo";
const number = new Intl.NumberFormat("pt-BR");

function scoreTone(score: number) {
  if (score >= 80) return { bar: "bg-[#1e9e62]", text: "text-[#13774a]" };
  if (score >= 50) return { bar: "bg-[#e5a100]", text: "text-[#8a5a00]" };
  return { bar: "bg-[#ba1650]", text: "text-[#ba1650]" };
}

// Root only: how far each clinic set itself up (setup score, the steps still
// missing) and, for the month, what she paid Zemana against her WhatsApp.
export default async function PerformancePage() {
  await requireRoot();
  const now = DateTime.now().setZone(ZONE).setLocale("pt-BR");
  const month = now.toFormat("yyyy-MM");

  const [clinics, usage, income, messages] = await Promise.all([
    listClinicSetup(),
    getClinicUsage(),
    incomeByClinic(month),
    messageTotals({
      from: now.startOf("month").toJSDate(),
      to: now.toJSDate(),
    }),
  ]);

  const scored = clinics
    .map((c) => {
      const steps = setupSteps(c, usage.get(c.id));
      return { ...c, steps, score: setupScore(steps) };
    })
    .sort((a, b) => a.score - b.score);

  const margins = clinicMargins(
    clinics.filter((c) => c.isActive),
    new Map(
      income.flatMap((i) => (i.clinicId ? [[i.clinicId, i.monthCents]] : [])),
    ),
    new Map(messages.map((m) => [m.clinicId, m.sent])),
  );
  const losing = margins.filter((m) => m.marginCents < 0).length;

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Desempenho"
        eyebrow={`${number.format(clinics.length)} clínicas · ${now.toFormat("LLLL 'de' yyyy")}`}
      />

      <section aria-labelledby="termometro" className="grid gap-3">
        <div className="grid gap-1">
          <h2
            id="termometro"
            className="font-heading text-2xl font-extrabold [font-stretch:80%]"
          >
            Termômetro de cada clínica
          </h2>
          <p className="text-sm text-muted-foreground">
            Quanto cada uma já montou da conta. As que estão mais atrás vêm
            primeiro: são as que precisam de uma ajuda.
          </p>
        </div>
        {scored.length === 0 ? (
          <p className="rounded-[1.5rem] border bg-card p-5 text-sm text-muted-foreground">
            Nenhuma clínica ainda.
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {scored.map((c, i) => {
              const tone = scoreTone(c.score);
              const missing = c.steps.filter((s) => !s.ok);
              return (
                <li
                  key={c.id}
                  style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
                  className="corte-rise grid gap-3 rounded-[1.5rem] border bg-card p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="grid min-w-0 gap-0.5">
                      <Link
                        href={`/admin/clinicas/${c.id}` as Route}
                        className="font-bold break-words underline-offset-4 hover:underline"
                      >
                        {c.name}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {c.isActive ? "Ativa" : "Desativada"} · desde{" "}
                        {DateTime.fromJSDate(c.createdAt)
                          .setZone(ZONE)
                          .toFormat("dd/MM/yyyy")}
                      </span>
                    </div>
                    <p
                      className={cn(
                        "font-heading text-3xl leading-none font-extrabold [font-stretch:78%] tabular-nums",
                        tone.text,
                      )}
                    >
                      {c.score}
                      <span className="text-base">%</span>
                    </p>
                  </div>
                  <div
                    role="meter"
                    aria-label={`Conta montada de ${c.name}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={c.score}
                    className="h-2.5 overflow-hidden rounded-full bg-muted"
                  >
                    <span
                      className={cn(
                        "corte-grow block h-full rounded-full",
                        tone.bar,
                      )}
                      style={{ width: `${Math.max(3, c.score)}%` }}
                    />
                  </div>
                  {missing.length === 0 ? (
                    <p className="text-sm font-semibold text-[#13774a]">
                      Tudo montado.
                    </p>
                  ) : (
                    <p className="text-sm">
                      <span className="font-semibold">Falta: </span>
                      {missing.map((s) => s.label).join(", ")}.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="lucro"
        className="grid gap-3 rounded-[1.5rem] border bg-card p-5"
      >
        <div className="grid gap-1">
          <h2
            id="lucro"
            className="font-heading text-2xl font-extrabold [font-stretch:80%]"
          >
            Lucro por clínica no mês
          </h2>
          <p className="text-sm text-muted-foreground">
            O que cada clínica ativa pagou (entradas recebidas no Financeiro,
            com a clínica escolhida) menos o WhatsApp dela, a{" "}
            {formatCents(MESSAGE_COST_CENTS)} por mensagem.
            {losing > 0
              ? ` ${losing === 1 ? "1 clínica está" : `${losing} clínicas estão`} dando prejuízo.`
              : ""}
          </p>
        </div>
        {margins.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma clínica ativa.
          </p>
        ) : (
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-1 py-2 font-semibold">Clínica</th>
                  <th className="px-1 py-2 text-right font-semibold">Pagou</th>
                  <th className="px-1 py-2 text-right font-semibold">
                    Mensagens
                  </th>
                  <th className="px-1 py-2 text-right font-semibold">
                    Custo WhatsApp
                  </th>
                  <th className="px-1 py-2 text-right font-semibold">Lucro</th>
                </tr>
              </thead>
              <tbody>
                {margins.map((m) => (
                  <tr key={m.clinicId} className="border-t">
                    <td className="px-1 py-2.5 font-semibold">{m.name}</td>
                    <td className="px-1 py-2.5 text-right tabular-nums">
                      {formatCents(m.receivedCents)}
                    </td>
                    <td className="px-1 py-2.5 text-right tabular-nums">
                      {number.format(m.messages)}
                    </td>
                    <td className="px-1 py-2.5 text-right tabular-nums">
                      {formatCents(m.costCents)}
                    </td>
                    <td
                      className={cn(
                        "px-1 py-2.5 text-right font-bold tabular-nums",
                        m.marginCents < 0
                          ? "text-[#ba1650]"
                          : m.marginCents > 0
                            ? "text-[#13774a]"
                            : "text-muted-foreground",
                      )}
                    >
                      {m.marginCents < 0 ? "− " : ""}
                      {formatCents(Math.abs(m.marginCents))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
