import {
  CalendarDays,
  CircleCheck,
  CircleCheckBig,
  Hourglass,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/db/schema";
import { latestUndoableImport } from "@/modules/agenda-import/undo";
import {
  clinicHasAppointments,
  listAppointmentsInRange,
  listRequestedFrom,
} from "@/modules/appointments/appointments";
import {
  asaasEnabled,
  getAccountView,
  REFUND_PENDING_APPROVAL,
} from "@/modules/asaas/accounts";
import { sweepBeforePanel } from "@/modules/asaas/deposits";
import { moduleActive, requireAdmin } from "@/modules/auth/session";
import { listActiveProfessionals } from "@/modules/professionals/professionals";
import {
  getBusinessHours,
  getSlotStepMinutes,
} from "@/modules/schedule/schedule";
import { localDayRange, todayLocal } from "@/modules/schedule/time";
import { listActiveServices } from "@/modules/services/services";

import { AgendaCalendar } from "./agenda-calendar";
import { AgendaSidePanel } from "./agenda-side-panel";
import { gridRange, toBusinessHours } from "./grid-range";
import { UndoShortcut } from "./importar/done-step";
import { Icon } from "./importar/icons";

export const metadata: Metadata = { title: "Agenda" };

const isActive = (status: string) =>
  (ACTIVE_APPOINTMENT_STATUSES as readonly string[]).includes(status);

// The day at a glance, above the calendar. Counts come from data the page
// already loads (today's events without cancelled, and the open requests).
function AgendaSummary({
  today,
  waiting,
}: {
  today: { status: string }[];
  waiting: number;
}) {
  const count = (status: string) =>
    today.filter((event) => event.status === status).length;
  const cards = [
    {
      label: "Hoje",
      value: today.length,
      hint: "atendimentos no dia",
      icon: CalendarDays,
    },
    {
      label: "Confirmados",
      value: count("confirmed"),
      hint: "de hoje",
      icon: CircleCheck,
    },
    {
      label: "Aguardando você",
      value: waiting,
      hint: "pedidos para confirmar",
      icon: Hourglass,
    },
    {
      label: "Concluídos",
      value: count("completed"),
      hint: "atendidos hoje",
      icon: CircleCheckBig,
    },
  ];
  return (
    <ul
      aria-label="Resumo do dia"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      {cards.map(({ label, value, hint, icon: CardIcon }, i) => (
        <li
          key={label}
          style={{ "--i": i } as React.CSSProperties}
          className={`corte-card corte-rise grid gap-1 rounded-2xl border bg-card p-4 ${i === 0 ? "corte-lead" : ""}`}
        >
          <span
            data-hint
            className="flex items-center justify-between pr-4 text-sm font-medium text-muted-foreground"
          >
            {label}
            <CardIcon aria-hidden="true" className="size-[18px]" />
          </span>
          <span className="font-heading text-[28px] leading-none font-extrabold [font-stretch:78%]">
            {value}
          </span>
          <span data-hint className="text-xs text-muted-foreground">
            {hint}
          </span>
        </li>
      ))}
    </ul>
  );
}

// Only while the clinic has no appointment at all: bring the phone's agenda.
function ImportHighlight() {
  return (
    <section className="relative overflow-hidden rounded-[1.5rem] border border-foreground/5 bg-[radial-gradient(120%_140%_at_100%_0%,rgb(245_199_0/0.22),transparent_55%),var(--card)] p-5 shadow-[0_18px_40px_-28px_rgba(20,3,58,0.45)] md:p-7">
      <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="grid gap-3">
          <span className="inline-flex w-fit items-center gap-1 rounded-full bg-primary/8 px-2 py-0.5 text-[11px] font-bold text-primary">
            <Icon name="spark" size={13} stroke={2.2} />
            Comece em 2 minutos
          </span>
          <h2 className="font-heading text-[26px] leading-tight font-extrabold [font-stretch:78%] md:text-[32px]">
            Sua agenda do celular,
            <br />
            inteira aqui dentro.
          </h2>
          <p className="max-w-[46ch] text-muted-foreground">
            Os horários que você já marcou viram atendimentos de verdade, com
            cliente e serviço. Você confere tudo antes de entrar.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild>
              <Link href="/admin/agenda/importar">
                <Icon name="phone" size={18} className="size-[18px]" />
                Importar agenda do celular
              </Link>
            </Button>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon
                name="apple"
                size={18}
                stroke={1.6}
                className="size-[18px]"
              />
              <Icon
                name="android"
                size={18}
                stroke={1.6}
                className="size-[18px]"
              />
              iPhone, Samsung, Motorola, Xiaomi
            </span>
          </div>
        </div>
        <div aria-hidden="true" className="hidden w-[220px] gap-2 md:grid">
          <div className="rotate-[-3deg] rounded-2xl border bg-card p-3 text-sm shadow-sm">
            <span className="text-xs text-muted-foreground">
              No seu celular
            </span>
            <div className="mt-1 rounded-lg border-l-[3px] border-[#4285f4] bg-[#eef3ff] px-2 py-1.5">
              <b>Maria unha</b>
              <div className="text-xs text-muted-foreground">14:00 – 15:00</div>
            </div>
          </div>
          <div className="flex justify-center text-primary">
            <Icon name="arrowDown" size={22} stroke={2.2} />
          </div>
          <div className="rotate-[2deg] rounded-2xl border bg-card p-3 text-sm shadow-sm">
            <span className="text-xs text-muted-foreground">Na Zemana</span>
            <div className="mt-1 flex items-center gap-2">
              <span className="inline-flex size-[30px] items-center justify-center rounded-full bg-primary font-heading text-xs font-extrabold text-white">
                M
              </span>
              <div>
                <b>Maria</b>
                <div className="text-xs text-muted-foreground">
                  Manicure · confirmado
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default async function AgendaPage() {
  const session = await requireAdmin();
  const { clinicId } = session;
  const now = new Date();
  const today = todayLocal();
  const { startsAt, endsAt } = localDayRange(today, today);
  // Expired Pix holds free their slots before the agenda is read.
  await sweepBeforePanel(clinicId);
  const [
    days,
    slotStepMinutes,
    services,
    requested,
    todayEvents,
    professionals,
    hasAppointments,
    undoable,
  ] = await Promise.all([
    getBusinessHours(clinicId),
    getSlotStepMinutes(clinicId),
    listActiveServices(clinicId),
    listRequestedFrom(clinicId, now),
    listAppointmentsInRange(
      clinicId,
      { from: startsAt, to: endsAt, includeCancelled: false },
      now,
    ),
    listActiveProfessionals(clinicId),
    clinicHasAppointments(clinicId),
    latestUndoableImport(clinicId, now),
  ]);
  const asaasView = asaasEnabled() ? await getAccountView(clinicId) : null;
  // With Financeiro off no deposit is charged and its page answers 404: only
  // a refund still waiting for her approval at Asaas matters.
  const financeOn = moduleActive(session, "finance");
  const asaasDisconnected = financeOn && asaasView?.status === "disconnected";
  const asaasError = asaasView?.lastError ?? null;
  const hasServices = services.length > 0;

  const servicesNotice = hasServices ? null : (
    <p className="rounded-lg border bg-card p-4 text-sm">
      Cadastre ao menos um serviço ativo para agendar.{" "}
      <Link
        href="/admin/servicos"
        className="font-semibold text-primary underline underline-offset-4"
      >
        Serviços
      </Link>
    </p>
  );

  // Stays until Asaas accepts a charge again (lastError back to null).
  const asaasNotice = asaasDisconnected ? (
    <p
      role="status"
      className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive"
    >
      Sua conta do Asaas desconectou. O sinal foi desligado e as marcações
      seguem sem sinal. Gere uma chave nova no Asaas e cole aqui.{" "}
      <Link
        href="/admin/financeiro/sinal-pix"
        className="font-semibold text-primary underline underline-offset-4"
      >
        Conectar conta
      </Link>
    </p>
  ) : asaasError === REFUND_PENDING_APPROVAL ? (
    <p
      role="status"
      className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive"
    >
      Um reembolso automático de sinal está aguardando sua aprovação no app do
      Asaas.{" "}
      {financeOn ? (
        <Link
          href="/admin/financeiro/sinal-pix"
          className="font-semibold text-primary underline underline-offset-4"
        >
          Ver recebimentos
        </Link>
      ) : null}
    </p>
  ) : financeOn && asaasError ? (
    <p
      role="status"
      className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive"
    >
      O Asaas recusou o sinal: {asaasError}. Os agendamentos online estão
      entrando sem sinal.{" "}
      <Link
        href="/admin/financeiro/sinal-pix"
        className="font-semibold text-primary underline underline-offset-4"
      >
        Ver recebimentos
      </Link>
    </p>
  ) : null;

  return (
    // data-layout="wide" lets the panel layout drop its narrow max width.
    // Computers open on the week, phones on the day's time grid.
    <div data-layout="wide" className="grid gap-5">
      <AgendaCalendar
        {...gridRange(days)}
        slotStepMinutes={slotStepMinutes}
        businessHours={toBusinessHours(days)}
        canCreate={hasServices}
        showProfessional={professionals.length > 1}
        headerAction={
          <Button asChild variant="outline">
            <Link href="/admin/agenda/importar">
              <Icon name="phone" size={18} className="size-[18px]" />
              Importar do celular
            </Link>
          </Button>
        }
        summary={
          <>
            {hasAppointments ? null : <ImportHighlight />}
            <AgendaSummary today={todayEvents} waiting={requested.length} />
          </>
        }
        notice={
          asaasNotice || servicesNotice || undoable ? (
            <div className="grid gap-3">
              {undoable ? (
                <UndoShortcut
                  importId={undoable.id}
                  imported={undoable.imported}
                  undoUntil={undoable.undoUntil.toISOString()}
                />
              ) : null}
              {asaasNotice}
              {servicesNotice}
            </div>
          ) : null
        }
        aside={
          <AgendaSidePanel
            now={now}
            requested={requested}
            today={todayEvents.filter((event) => isActive(event.status))}
          />
        }
      />
    </div>
  );
}
