import { DateTime } from "luxon";
import type { Metadata, Route } from "next";
import Image from "next/image";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { requireRoot } from "@/modules/auth/session";
import { listClinicSetup } from "@/modules/clinics/clinics";
import {
  buildAlerts,
  clinicFunnel,
  MESSAGE_COST_CENTS,
  type AlertTone,
} from "@/modules/platform/insights";
import {
  incomeByClinic,
  ledgerHistory,
  listLedger,
} from "@/modules/platform/ledger";
import { ledgerSummary } from "@/modules/platform/ledger-summary";
import { messageTotals } from "@/modules/platform/message-log";
import {
  getAccountTotals,
  getClinicUsage,
  getErrorSummary,
} from "@/modules/platform/monitoring";
import { formatCents } from "@/modules/services/fields";
import { countUnresolvedTickets } from "@/modules/support/tickets";

export const metadata: Metadata = { title: "Visão geral" };

const ZONE = "America/Sao_Paulo";
const HISTORY_MONTHS = 6;
const number = new Intl.NumberFormat("pt-BR");

// A 3D icon in a corner of a card. Decorative.
function Icon3D({ name }: { name: string }) {
  return (
    <Image
      src={`/landing/3d/${name}.webp`}
      alt=""
      aria-hidden="true"
      width={80}
      height={80}
      className="corte-float pointer-events-none absolute -top-2 -right-2 w-[4.5rem] drop-shadow-[0_12px_16px_rgba(42,0,129,0.25)] select-none"
    />
  );
}

function Kpi({
  label,
  value,
  detail,
  icon,
  lead = false,
  index,
}: {
  label: string;
  value: string;
  detail: string;
  icon: string;
  lead?: boolean;
  index: number;
}) {
  return (
    <div
      style={{ "--i": index } as React.CSSProperties}
      className={cn(
        "corte-rise relative overflow-hidden rounded-[1.5rem] border p-5",
        lead ? "border-transparent bg-[#14033a] text-white" : "bg-card",
      )}
    >
      <Icon3D name={icon} />
      <p
        className={cn(
          "pr-14 text-sm font-semibold",
          lead ? "text-white/70" : "text-muted-foreground",
        )}
      >
        {label}
      </p>
      <p
        className={cn(
          "mt-2 font-heading text-[2.25rem] leading-none font-extrabold [font-stretch:78%]",
          lead && "text-highlight",
        )}
      >
        {value}
      </p>
      <p
        className={cn(
          "mt-2 text-xs font-semibold",
          lead ? "text-white/70" : "text-muted-foreground",
        )}
      >
        {detail}
      </p>
    </div>
  );
}

function Panel({
  title,
  href,
  children,
  index,
}: {
  title: string;
  href?: Route;
  children: React.ReactNode;
  index: number;
}) {
  return (
    <section
      aria-label={title}
      style={{ "--i": index } as React.CSSProperties}
      className="corte-rise rounded-[1.5rem] border bg-card p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-extrabold [font-stretch:80%]">
          {title}
        </h2>
        {href ? (
          <Link
            href={href}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary-text underline-offset-4 hover:underline"
          >
            Abrir →
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Status({
  tone,
  label,
  value,
}: {
  tone: string;
  label: string;
  value: string;
}) {
  return (
    <li className="flex items-center gap-2.5 rounded-xl bg-muted px-3 py-2.5 text-sm">
      <span
        aria-hidden="true"
        className={cn("size-2.5 shrink-0 rounded-full", tone)}
      />
      {label}
      <b className="ml-auto tabular-nums">{value}</b>
    </li>
  );
}

const ALERT_STYLE: Record<
  AlertTone,
  { box: string; dot: string; label: string }
> = {
  danger: {
    box: "border-[#ba1650]/30 bg-[#ba1650]/8",
    dot: "bg-[#ba1650]",
    label: "Urgente",
  },
  warning: {
    box: "border-[#e5a100]/40 bg-[#f5c700]/12",
    dot: "bg-[#e5a100]",
    label: "Atenção",
  },
  info: {
    box: "border-primary/25 bg-primary/6",
    dot: "bg-primary",
    label: "Para ver",
  },
};

// What needs root now, worst first; a calm line when nothing does.
function Alerts({ alerts }: { alerts: ReturnType<typeof buildAlerts> }) {
  if (alerts.length === 0)
    return (
      <p className="corte-rise flex items-center gap-2.5 rounded-[1.25rem] border border-[#1e9e62]/30 bg-[#1e9e62]/8 px-4 py-3 text-sm font-semibold">
        <span
          aria-hidden="true"
          className="size-2.5 rounded-full bg-[#1e9e62]"
        />
        Tudo em ordem: nenhuma clínica parada, nada atrasado, nenhum chamado.
      </p>
    );
  return (
    <section aria-label="Alertas" className="grid gap-2">
      <h2 className="font-heading text-xl font-extrabold [font-stretch:80%]">
        Precisa de você ({alerts.length})
      </h2>
      <ul className="grid gap-2 md:grid-cols-2">
        {alerts.slice(0, 8).map((alert, i) => {
          const style = ALERT_STYLE[alert.tone];
          return (
            <li
              key={`${alert.href}-${alert.title}`}
              style={{ "--i": i } as React.CSSProperties}
              className="corte-rise"
            >
              <Link
                href={alert.href as Route}
                className={cn(
                  "flex min-h-16 items-start gap-3 rounded-[1.25rem] border px-4 py-3 outline-none hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  style.box,
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-1.5 size-2.5 shrink-0 rounded-full",
                    style.dot,
                  )}
                />
                <span className="grid min-w-0 gap-0.5">
                  <span className="text-sm font-bold">
                    <span className="sr-only">{style.label}: </span>
                    {alert.title}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {alert.detail}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="ml-auto self-center font-bold"
                >
                  →
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Root only: how Zemana is doing at a glance. Every number comes from the
// system (the Zemana ledger, the clinics, their usage, the WhatsApp log and
// the error log); each panel links to its full screen.
export default async function RootOverviewPage() {
  const session = await requireRoot();
  const now = DateTime.now().setZone(ZONE).setLocale("pt-BR");
  const month = now.toFormat("yyyy-MM");
  const months = Array.from({ length: HISTORY_MONTHS }, (_, i) =>
    now.startOf("month").minus({ months: HISTORY_MONTHS - 1 - i }),
  );

  const [
    ledger,
    history,
    clinics,
    usage,
    accounts,
    errors,
    messages,
    income,
    tickets,
  ] = await Promise.all([
    listLedger(month),
    ledgerHistory(months[0]!.toFormat("yyyy-MM"), month),
    listClinicSetup(),
    getClinicUsage(),
    getAccountTotals(now.toJSDate()),
    getErrorSummary(now.toJSDate()),
    messageTotals({
      from: now.startOf("month").toJSDate(),
      to: now.toJSDate(),
    }),
    incomeByClinic(month),
    countUnresolvedTickets(),
  ]);

  const s = ledgerSummary(
    ledger.map((r) => ({ ...r, direction: r.direction as "in" | "out" })),
    month,
    now.toISODate()!,
  );
  const active = clinics.filter((c) => c.isActive).length;
  const rows = clinics.map((c) => ({ ...c, usage: usage.get(c.id) }));
  const booked30d = rows.reduce(
    (sum, c) => sum + (c.usage?.appointments30d ?? 0),
    0,
  );
  const online30d = rows.reduce((sum, c) => sum + (c.usage?.online30d ?? 0), 0);
  const top = [...rows]
    .sort(
      (a, b) =>
        (b.usage?.appointments30d ?? 0) - (a.usage?.appointments30d ?? 0),
    )
    .slice(0, 6);

  const byMonth = new Map(history.map((h) => [h.month, h]));
  const bars = months.map((m) => {
    const key = m.toFormat("yyyy-MM");
    return {
      key,
      label: m.toFormat("LLL").replace(".", ""),
      inCents: byMonth.get(key)?.inCents ?? 0,
      outCents: byMonth.get(key)?.outCents ?? 0,
    };
  });
  const tallest = Math.max(1, ...bars.flatMap((b) => [b.inCents, b.outCents]));

  const sent = messages.reduce((sum, m) => sum + m.sent, 0);
  const failed = messages.reduce((sum, m) => sum + m.failed, 0);
  const reminders = messages.reduce((sum, m) => sum + m.reminders, 0);

  const alerts = buildAlerts({
    now: now.toJSDate(),
    today: now.toISODate()!,
    clinics: rows.map((c) => ({
      id: c.id,
      name: c.name,
      isActive: c.isActive,
      createdAt: c.createdAt,
      lastActivityAt: c.usage?.lastActivityAt ?? null,
    })),
    openIncome: ledger.filter((e) => e.direction === "in" && !e.paidOn),
    whatsapp: { sent, failed },
    errors24h: errors.last24h,
    unresolvedTickets: tickets,
  });
  const funnel = clinicFunnel(
    clinics,
    usage,
    new Set(income.flatMap((i) => (i.clinicId ? [i.clinicId] : []))),
  );
  const funnelTop = Math.max(1, funnel[0]?.count ?? 0);

  const firstName = session.user.name.trim().split(/\s+/)[0] ?? "";
  const greeting =
    now.hour < 12 ? "Bom dia" : now.hour < 18 ? "Boa tarde" : "Boa noite";
  const dateLabel = now.toFormat("cccc, d 'de' LLLL");

  return (
    <div className="grid grid-cols-1 gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <p className="text-sm font-semibold text-muted-foreground first-letter:uppercase">
            {dateLabel}
          </p>
          <h1 className="font-heading text-3xl leading-none font-extrabold tracking-tight [font-stretch:78%] md:text-[44px]">
            {greeting}, {firstName}
            <span aria-hidden="true" className="corte-dot">
              .
            </span>
          </h1>
        </div>
        <Link
          href={"/admin/clinicas" as Route}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-highlight px-5 font-bold text-highlight-foreground shadow-[0_10px_24px_-14px_rgba(0,0,0,0.5)]"
        >
          Ver clínicas
        </Link>
      </header>

      <Alerts alerts={alerts} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          index={0}
          lead
          icon="wallet"
          label="Saldo do mês"
          value={formatCents(s.balanceCents)}
          detail={`Entrou ${formatCents(s.receivedCents)} · saiu ${formatCents(s.paidCents)}`}
        />
        <Kpi
          index={1}
          icon="star"
          label="Clínicas ativas"
          value={number.format(active)}
          detail={`de ${number.format(clinics.length)} cadastradas`}
        />
        <Kpi
          index={2}
          icon="calender"
          label="Agendamentos (30 dias)"
          value={number.format(booked30d)}
          detail={
            booked30d > 0
              ? `${Math.round((online30d / booked30d) * 100)}% pelo link`
              : "nenhum ainda"
          }
        />
        <Kpi
          index={3}
          icon="mobile"
          label="Clientes com conta"
          value={number.format(accounts.client)}
          detail={`+${number.format(accounts.client30d)} nos últimos 30 dias`}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Panel index={4} title="Clínicas" href={"/admin/clinicas" as Route}>
          {top.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma clínica ainda.
            </p>
          ) : (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[30rem] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="px-1 py-2 font-semibold">Clínica</th>
                    <th className="px-1 py-2 font-semibold">Situação</th>
                    <th className="px-1 py-2 text-right font-semibold">
                      Agend. 30d
                    </th>
                    <th className="px-1 py-2 text-right font-semibold">
                      Pacientes
                    </th>
                    <th className="px-1 py-2 text-right font-semibold">
                      Último uso
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((c) => (
                    <tr key={c.id} className="border-t">
                      <td className="px-1 py-2.5">
                        <Link
                          href={`/admin/clinicas/${c.id}` as Route}
                          className="font-semibold underline-offset-4 hover:underline"
                        >
                          {c.name}
                        </Link>
                      </td>
                      <td className="px-1 py-2.5">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
                            c.isActive
                              ? "bg-[#ddf5e8] text-[#13774a]"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {c.isActive ? "Ativa" : "Desativada"}
                        </span>
                      </td>
                      <td className="px-1 py-2.5 text-right tabular-nums">
                        {number.format(c.usage?.appointments30d ?? 0)}
                      </td>
                      <td className="px-1 py-2.5 text-right tabular-nums">
                        {number.format(c.usage?.patients ?? 0)}
                      </td>
                      <td className="px-1 py-2.5 text-right text-muted-foreground">
                        {c.usage?.lastActivityAt
                          ? DateTime.fromJSDate(c.usage.lastActivityAt)
                              .setLocale("pt-BR")
                              .toRelative({ base: now })
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-3">
          <Panel
            index={5}
            title="Entradas e saídas"
            href={"/admin/zemana" as Route}
          >
            {tallest === 1 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Nenhum lançamento pago nos últimos {HISTORY_MONTHS} meses.
              </p>
            ) : null}
            <div
              hidden={tallest === 1}
              role="img"
              aria-label={`Últimos ${HISTORY_MONTHS} meses: ${bars
                .map(
                  (b) =>
                    `${b.label}, entrou ${formatCents(b.inCents)} e saiu ${formatCents(b.outCents)}`,
                )
                .join("; ")}`}
              className="flex h-36 items-end gap-2"
            >
              {bars.map((b) => (
                <div
                  key={b.key}
                  className="grid h-full flex-1 grid-rows-[1fr_auto] gap-1 text-center text-[11px] text-muted-foreground"
                >
                  <div className="flex items-end justify-center gap-1">
                    <span
                      className="corte-grow w-1/2 rounded-t-md bg-primary"
                      style={{ height: `${(b.inCents / tallest) * 100}%` }}
                    />
                    <span
                      className="corte-grow w-1/2 rounded-t-md bg-[#c9b8ff]"
                      style={{ height: `${(b.outCents / tallest) * 100}%` }}
                    />
                  </div>
                  {b.label}
                </div>
              ))}
            </div>
            <p className="mt-3 flex gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-primary" /> Entrou
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-[#c9b8ff]" /> Saiu
              </span>
            </p>
          </Panel>

          <Panel
            index={6}
            title="WhatsApp no mês"
            href={"/admin/mensagens" as Route}
          >
            <p className="font-heading text-3xl leading-none font-extrabold [font-stretch:78%]">
              {number.format(sent)}{" "}
              <span className="text-base font-semibold text-muted-foreground">
                mensagens enviadas
              </span>
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {number.format(reminders)} lembretes ·{" "}
              {failed > 0 ? (
                <b className="text-destructive">
                  {number.format(failed)} com falha
                </b>
              ) : (
                "nenhuma falha"
              )}
            </p>
            <p className="mt-3 text-sm font-semibold">
              Custo estimado: {formatCents(sent * MESSAGE_COST_CENTS)}{" "}
              <span className="font-normal text-muted-foreground">
                (R$ 0,17 cada)
              </span>
            </p>
          </Panel>
        </div>
      </div>

      <Panel
        index={7}
        title="Funil das clínicas"
        href={"/admin/desempenho" as Route}
      >
        <ol className="grid gap-2">
          {funnel.map((step, i) => (
            <li
              key={step.label}
              className="grid grid-cols-[9.5rem_1fr_auto] items-center gap-3 text-sm"
            >
              <span className="font-semibold">{step.label}</span>
              <span className="h-3 overflow-hidden rounded-full bg-muted">
                <span
                  className="corte-grow block h-full rounded-full bg-primary"
                  style={{
                    width: `${Math.max(2, (step.count / funnelTop) * 100)}%`,
                    opacity: 1 - i * 0.14,
                  }}
                />
              </span>
              <b className="w-8 text-right tabular-nums">
                {number.format(step.count)}
              </b>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          Cada passo conta só as clínicas que passaram pelo anterior.
        </p>
      </Panel>

      <Panel
        index={8}
        title="Monitoramento"
        href={"/admin/monitoramento" as Route}
      >
        <ul className="grid gap-2 sm:grid-cols-3">
          <Status
            tone={errors.last24h === 0 ? "bg-[#1e9e62]" : "bg-[#ba1650]"}
            label="Erros nas últimas 24 h"
            value={number.format(errors.last24h)}
          />
          <Status
            tone={errors.last7d === 0 ? "bg-[#1e9e62]" : "bg-[#e5a100]"}
            label="Erros em 7 dias"
            value={number.format(errors.last7d)}
          />
          <Status
            tone="bg-primary"
            label="Contas da equipe"
            value={number.format(accounts.admin + accounts.root)}
          />
        </ul>
      </Panel>
    </div>
  );
}
