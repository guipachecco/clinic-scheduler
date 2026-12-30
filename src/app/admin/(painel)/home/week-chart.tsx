import { DateTime } from "luxon";

import { cn } from "@/lib/utils";

// Appointments of the coming days, one bar a day. Every bar carries its
// number, so nothing depends on hovering.
export function WeekChart({
  days,
}: {
  days: { date: string; count: number }[];
}) {
  const max = Math.max(...days.map((day) => day.count), 1);
  return (
    <ol className="grid h-44 grid-cols-7 gap-2">
      {days.map((day, index) => {
        const date = DateTime.fromISO(day.date, { locale: "pt-BR" });
        return (
          <li
            key={day.date}
            className="grid grid-rows-[1fr_auto] gap-2 text-center"
          >
            <span className="flex min-h-0 flex-col items-center justify-end gap-1">
              <span
                className={cn(
                  "text-sm font-bold tabular-nums",
                  day.count === 0 && "text-muted-foreground",
                )}
              >
                {day.count}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "w-full max-w-6 rounded-t",
                  day.count === 0
                    ? "bg-border"
                    : "bg-[#5b2ee0] dark:bg-[#8b6cf0]",
                )}
                style={{
                  height: day.count === 0 ? 2 : `${(day.count / max) * 75}%`,
                }}
              />
            </span>
            <span
              className={cn(
                "text-xs text-muted-foreground",
                index === 0 && "font-bold text-foreground",
              )}
            >
              <span aria-hidden="true">
                {index === 0 ? "hoje" : date.toFormat("ccc").replace(".", "")}
              </span>
              <span className="sr-only">
                {date.toFormat("cccc, d 'de' LLLL")}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
