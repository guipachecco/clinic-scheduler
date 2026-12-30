import Link from "next/link";

import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";
import type { DayItem } from "@/modules/dashboard/day";

import { StatusBadge } from "../agenda/status-badge";

function Row({
  item,
  time,
  isNext = false,
}: {
  item: DayItem;
  time: string;
  isNext?: boolean;
}) {
  const done = item.status === "completed";
  const cancelled = item.status === "cancelled";
  return (
    <li className="relative">
      <Link
        href={`/admin/agenda/${item.id}`}
        className="flex min-h-16 items-center gap-3 rounded-2xl py-2 pr-3 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span
          className={cn(
            "w-13 shrink-0 text-right font-heading font-extrabold tabular-nums",
            (done || cancelled) && "text-muted-foreground",
          )}
        >
          {time}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "relative z-10 grid size-6 shrink-0 place-content-center rounded-full border-2 border-input bg-background [&_svg]:size-3.5 [&_svg]:stroke-[3]",
            done && "border-primary bg-primary text-primary-foreground",
            isNext && "border-highlight bg-highlight",
          )}
        >
          {done ? <Icon name="check" /> : null}
        </span>
        <span className="grid min-w-0 flex-1">
          <span
            className={cn(
              "truncate font-semibold",
              done && "text-muted-foreground",
              cancelled && "text-muted-foreground line-through",
            )}
          >
            {item.patientName}
            {done ? <span className="sr-only"> (concluído)</span> : null}
          </span>
          <span className="truncate text-sm text-muted-foreground">
            {item.serviceName}
          </span>
        </span>
        {item.status === "requested" || item.status === "no_show" ? (
          <StatusBadge
            status={item.status}
            label={item.status === "requested" ? "Pedido" : "Faltou"}
            className="shrink-0 px-2.5 py-0.5 text-xs"
          />
        ) : null}
      </Link>
    </li>
  );
}

// Início's timeline of today. Each row opens the appointment; the cancelled
// ones stay folded under the list.
export function DayList({
  items,
  nextId,
  zone,
}: {
  items: DayItem[];
  nextId: string | null;
  zone: string;
}) {
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const active = items.filter((item) => item.status !== "cancelled");
  const cancelled = items.filter((item) => item.status === "cancelled");
  return (
    <div className="grid gap-2">
      {active.length > 0 ? (
        <ol
          aria-label="Atendimentos de hoje"
          className="relative before:absolute before:inset-y-8 before:left-[75px] before:w-0.5 before:bg-border"
        >
          {active.map((item) => (
            <Row
              key={item.id}
              item={item}
              time={time.format(item.startsAt)}
              isNext={item.id === nextId}
            />
          ))}
        </ol>
      ) : null}
      {cancelled.length > 0 ? (
        <details>
          <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {cancelled.length === 1
              ? "1 desmarcado"
              : `${cancelled.length} desmarcados`}
          </summary>
          <ul aria-label="Desmarcados de hoje">
            {cancelled.map((item) => (
              <Row
                key={item.id}
                item={item}
                time={time.format(item.startsAt)}
              />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
