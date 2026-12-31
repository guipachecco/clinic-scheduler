import type { Metadata, Route } from "next";
import Link from "next/link";

import { requireAdmin } from "@/modules/auth/session";
import { getClinicBranding } from "@/modules/branding/branding";
import { greeting } from "@/modules/dashboard/day";
import { getPanelHome } from "@/modules/dashboard/dashboard";
import { getDayClosing } from "@/modules/dashboard/day-closings";
import { reminderLinkFor } from "@/modules/reminders/manual";
import { todayLocal } from "@/modules/schedule/time";
import { formatCents } from "@/modules/services/fields";

import { PendingLinkNotice } from "./pacientes/pending-link-notice";
import { agendarClass, FloatingAgendar, PlusIcon } from "./home/agendar-fab";
import { DayList } from "./home/day-list";
import { HomeHeader } from "./home/home-header";
import { InstallCard } from "./home/install-card";
import { NextCard } from "./home/next-card";
import { WeekChart } from "./home/week-chart";

export const metadata: Metadata = { title: "Início" };

function Fact({
  id,
  label,
  value,
}: {
  id: string;
  label: string;
  value: string;
}) {
  return (
    <div
      data-testid={`stat-${id}`}
      className="flex items-baseline justify-between gap-3 py-3"
    >
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-heading text-lg font-extrabold break-words tabular-nums">
        {value}
      </dd>
    </div>
  );
}

export default async function PanelHomePage() {
  // Pages render in parallel with their layout, so each page checks again.
  const session = await requireAdmin();
  const now = new Date();
  const [home, branding] = await Promise.all([
    getPanelHome(session.clinicId, now),
    getClinicBranding(session.clinicId),
  ]);
  const {
    today,
    summary,
    next,
    nextDayFirst,
    alerts,
    birthdays,
    pendingLinks,
    week,
  } = home;
  // The card's WhatsApp opens with the reminder already typed.
  const reminderHref = next
    ? await reminderLinkFor(session.clinicId, next, now)
    : null;

  const canClose = !next && summary.count > 0;
  const closed =
    canClose && (await getDayClosing(session.clinicId, todayLocal())) !== null;

  const done = today.items.filter((i) => i.status === "completed").length;

  const firstName = session.user.name.trim().split(/\s+/)[0] ?? "";
  const dateLabel = new Intl.DateTimeFormat("pt-BR", {
    timeZone: today.zone,
    weekday: "long",
    day: "numeric",
    month: "long",
  })
    .format(now)
    .replace(/^./, (c) => c.toUpperCase());

  return (
    <div className="grid max-w-5xl gap-6 pb-24 md:pb-0">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <HomeHeader
            greeting={greeting(now, today.zone)}
            firstName={firstName}
            dateLabel={dateLabel}
            photoId={branding?.ownerPhotoMediaId ?? null}
            alerts={alerts}
            alertsHref={
              pendingLinks.length > 0 ? ("#avisos" as Route) : "/admin/agenda"
            }
          />
        </div>
        {/* Computer: a normal button at the top. */}
        <Link
          href="/admin/agenda/novo"
          className={`hidden min-h-11 md:inline-flex ${agendarClass}`}
        >
          <PlusIcon />
          Agendar
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <NextCard
          next={next}
          nextDayFirst={nextDayFirst}
          now={now}
          zone={today.zone}
          reminderHref={reminderHref}
          canClose={canClose}
          closed={closed}
        />

        <section
          aria-labelledby="dia-titulo"
          className="grid content-start gap-3 rounded-3xl border bg-card p-5 md:p-6"
        >
          <h2 id="dia-titulo" className="font-heading text-lg font-bold">
            Seu dia
          </h2>
          <p data-testid="stat-hoje">
            <span className="font-heading text-5xl leading-none font-extrabold [font-stretch:78%] tabular-nums">
              {summary.count}
            </span>{" "}
            <span className="text-muted-foreground">
              {summary.count === 1 ? "atendimento hoje" : "atendimentos hoje"}
            </span>
          </p>
          {summary.count > 0 ? (
            <div className="grid gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 overflow-hidden rounded-full bg-muted"
              >
                <span
                  className="block h-full rounded-full bg-highlight"
                  style={{ width: `${(done / summary.count) * 100}%` }}
                />
              </span>
              <span className="text-sm text-muted-foreground">
                {done} de {summary.count}{" "}
                {summary.count === 1 ? "concluído" : "concluídos"}
              </span>
            </div>
          ) : null}
          <dl className="divide-y border-t">
            {summary.previsto ? (
              <Fact
                id="previsto"
                label="Previsto para hoje"
                value={`${formatCents(Math.round(summary.previsto.cents / 100) * 100).replace(",00", "")}${summary.previsto.partial ? "+" : ""}`}
              />
            ) : null}
            <Fact
              id="site"
              label="Marcados pelo site"
              value={String(summary.online)}
            />
          </dl>
          {birthdays > 0 ? (
            <Link
              href="/admin/pacientes/aniversariantes"
              data-testid="aviso-aniversariantes"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-secondary px-4 text-sm font-semibold text-secondary-foreground hover:bg-secondary/80"
            >
              {birthdays === 1
                ? "1 aniversariante hoje"
                : `${birthdays} aniversariantes hoje`}
            </Link>
          ) : null}
        </section>

        <section
          aria-labelledby="hoje-titulo"
          className="grid min-w-0 content-start gap-2"
        >
          <div className="flex items-center justify-between">
            <h2 id="hoje-titulo" className="font-heading text-lg font-bold">
              Hoje
            </h2>
            <Link
              href="/admin/agenda"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline dark:text-foreground"
            >
              Ver agenda
            </Link>
          </div>
          {today.items.length > 0 ? (
            <DayList
              items={today.items}
              nextId={next?.id ?? null}
              zone={today.zone}
            />
          ) : (
            <p className="rounded-2xl border border-dashed bg-card px-4 py-6 text-center text-sm text-muted-foreground">
              {today.closed ? "Fechado hoje." : "Nenhum atendimento hoje."}
            </p>
          )}
        </section>

        <section
          aria-labelledby="semana-titulo"
          className="grid content-start gap-3 self-start rounded-3xl border bg-card p-5 md:p-6"
        >
          <h2 id="semana-titulo" className="font-heading text-lg font-bold">
            Próximos 7 dias
          </h2>
          <WeekChart days={week} />
        </section>
      </div>

      {pendingLinks.length > 0 ? (
        <section id="avisos" aria-label="Avisos" className="grid gap-3">
          {pendingLinks.map((link) => (
            <PendingLinkNotice key={link.provisionalId} link={link} />
          ))}
        </section>
      ) : null}

      <InstallCard />

      {/* Phone: floats above the bottom bar (the page keeps room under the list). */}
      <FloatingAgendar />
    </div>
  );
}
