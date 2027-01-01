import Link from "next/link";

import { startsIn, type DayItem } from "@/modules/dashboard/day";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

import { ReminderButton } from "./reminder-button";

const actionClass =
  "inline-flex min-h-11 items-center rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none";

function CloseDayLink({ closed }: { closed: boolean }) {
  return closed ? (
    <Link href="/admin/ponto-final" className={actionClass}>
      Ver o fechamento
    </Link>
  ) : (
    <Link
      href="/admin/ponto-final"
      className="inline-flex min-h-11 w-fit items-center rounded-lg bg-highlight px-4 text-sm font-extrabold text-highlight-foreground transition-colors hover:bg-highlight/85 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
    >
      Dar o ponto final no dia
    </Link>
  );
}

// "Próxima": the next appointment of today with shortcuts, or the first one of
// the coming days when today has no more.
export function NextCard({
  next,
  nextDayFirst,
  now,
  zone = CLINIC_TIME_ZONE,
  reminderHref = null,
  canClose = false,
  closed = false,
}: {
  next: DayItem | null;
  nextDayFirst: DayItem | null;
  now: Date;
  zone?: string;
  // The conversation with the reminder already typed (reminderLinkFor).
  reminderHref?: string | null;
  // Today had appointments and none is left: offers "Ponto final do dia".
  canClose?: boolean;
  // She already gave today its "ponto final".
  closed?: boolean;
}) {
  const shown = next ?? nextDayFirst;
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const day = new Intl.DateTimeFormat("pt-BR", {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const digits = next?.patientPhone?.replace(/\D/g, "") ?? "";

  return (
    <section
      aria-label="Próxima"
      className="corte-hero grid content-between gap-5 rounded-3xl p-5 md:p-7"
    >
      <p className="text-sm font-semibold text-white/75">
        {next
          ? `Próximo atendimento · ${startsIn(next.startsAt, now)}`
          : closed
            ? "Dia encerrado"
            : "Sem mais atendimentos hoje"}
      </p>
      {shown ? (
        <div className="grid gap-1">
          <span className="font-heading text-6xl leading-none font-extrabold tracking-tight text-highlight [font-stretch:78%] tabular-nums md:text-7xl">
            {time.format(shown.startsAt)}
          </span>
          {next ? null : (
            <span className="font-semibold first-letter:uppercase">
              {day.format(shown.startsAt)}
            </span>
          )}
          <span className="mt-2 font-heading text-xl font-bold break-words md:text-2xl">
            {shown.patientName}
          </span>
          <span className="text-white/75">
            {shown.serviceName} · {shown.durationMinutes} min
          </span>
        </div>
      ) : (
        <p className="font-heading text-2xl font-bold">
          Nada marcado nos próximos dias
        </p>
      )}
      {shown ? (
        <div className="flex flex-wrap gap-2">
          {canClose ? <CloseDayLink closed={closed} /> : null}
          {next && (reminderHref || digits) ? (
            <ReminderButton
              href={
                reminderHref ?? `https://api.whatsapp.com/send?phone=${digits}`
              }
              appointmentId={next.id}
              mark={Boolean(reminderHref) && next.status === "confirmed"}
              className={actionClass}
            />
          ) : null}
          <Link
            href={`/admin/pacientes/${shown.patientId}`}
            className={actionClass}
          >
            Ver ficha
          </Link>
        </div>
      ) : canClose ? (
        <CloseDayLink closed={closed} />
      ) : null}
    </section>
  );
}
