import { cn } from "@/lib/utils";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

const part = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: CLINIC_TIME_ZONE,
    ...options,
  }).format(date);

// A day as a calendar leaf: "29" over "jan".
export function DateBlock({
  date,
  className,
}: {
  date: Date;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid size-12 shrink-0 place-content-center rounded-xl bg-secondary text-center font-heading text-secondary-foreground",
        className,
      )}
    >
      <span className="text-lg leading-none font-extrabold tabular-nums">
        {part(date, { day: "2-digit" })}
      </span>{" "}
      <span className="text-xs leading-tight font-semibold">
        {part(date, { month: "short" }).replace(".", "")}
      </span>
    </span>
  );
}
