import type { Route } from "next";
import Link from "next/link";

import { Icon } from "@/components/icon";
import type { PatientAppointmentItem } from "@/modules/appointments/appointments";
import { STATUS_LABELS } from "@/modules/appointments/fields";
import { formatLocal } from "@/modules/schedule/time";

import { StatusBadge } from "../../agenda/status-badge";
import { DateBlock } from "../../date-block";

const SHOWN = 5;

// Today's year goes without saying.
const yearOf = (date: Date) => formatLocal(date, "dd/MM/yyyy").slice(6);

function AppointmentList({ items }: { items: PatientAppointmentItem[] }) {
  const thisYear = yearOf(new Date());
  return (
    <ul className="grid">
      {items.map((item) => {
        const year = yearOf(item.startsAt);
        return (
          <li key={item.id}>
            <Link
              href={`/admin/agenda/${item.id}` as Route}
              className="-mx-2 flex min-h-16 items-center gap-4 rounded-2xl px-2 py-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <DateBlock
                date={item.startsAt}
                className={
                  item.status === "cancelled"
                    ? "bg-status-cancelled text-status-cancelled-foreground"
                    : undefined
                }
              />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-semibold break-words">
                  {item.serviceName}
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {year === thisYear ? null : `${year}, `}
                  {formatLocal(item.startsAt, "HH:mm")}
                </span>
              </span>
              {/* Done is what a past one is expected to be. */}
              {item.status === "completed" ? (
                <span className="sr-only">{STATUS_LABELS.completed}</span>
              ) : (
                <StatusBadge
                  status={item.status}
                  className="shrink-0 px-2.5 py-0.5 text-xs"
                />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// The one booking she is coming for.
function NextAppointment({ item }: { item: PatientAppointmentItem }) {
  return (
    <Link
      href={`/admin/agenda/${item.id}` as Route}
      className="flex items-center gap-4 rounded-3xl bg-secondary p-5 text-secondary-foreground outline-none hover:ring-2 hover:ring-primary/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:gap-5"
    >
      <DateBlock
        date={item.startsAt}
        className="size-18 rounded-2xl bg-primary text-primary-foreground [&>span:first-child]:text-3xl [&>span:last-child]:text-sm"
      />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-sm">Próximo horário</span>
        <span className="font-heading text-2xl leading-tight font-extrabold tabular-nums">
          {formatLocal(item.startsAt, "HH:mm")}
        </span>
        <span className="break-words">{item.serviceName}</span>
      </span>
      {item.status === "confirmed" ? (
        <Icon name="chevronRight" />
      ) : (
        <StatusBadge status={item.status} className="shrink-0" />
      )}
    </Link>
  );
}

// The next and the latest appointments. A cancelled one is never "next": it
// goes with the history.
export function AppointmentHistory({
  upcoming,
  past,
}: {
  upcoming: PatientAppointmentItem[];
  past: PatientAppointmentItem[];
}) {
  const next = upcoming.filter((item) => item.status !== "cancelled");
  const history = [
    ...upcoming.filter((item) => item.status === "cancelled").reverse(),
    ...past,
  ];
  const older = history.slice(SHOWN);
  return (
    <section aria-labelledby="atendimentos" className="grid gap-6">
      <h2 id="atendimentos" className="sr-only">
        Atendimentos
      </h2>
      {next[0] ? (
        <NextAppointment item={next[0]} />
      ) : (
        <p className="rounded-3xl border-2 border-dashed p-5 text-muted-foreground">
          Nenhum horário marcado.
        </p>
      )}
      {next.length > 1 ? (
        <div className="grid gap-2">
          <h3 className="font-heading text-lg font-bold">Depois</h3>
          <AppointmentList items={next.slice(1)} />
        </div>
      ) : null}
      {history.length > 0 ? (
        <div className="grid gap-2">
          <h3 className="font-heading text-lg font-bold">Histórico</h3>
          <AppointmentList items={history.slice(0, SHOWN)} />
          {older.length > 0 ? (
            <details>
              <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-md text-sm font-semibold text-primary-text outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                Ver mais {older.length}
              </summary>
              <AppointmentList items={older} />
            </details>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
