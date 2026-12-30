import { cn } from "@/lib/utils";

import { money } from "./ui";

// Money in, day by day, inside the hero. The exact figures are in the Caixa;
// here a bar shows its own on hover.
export function MonthChart({
  byDay,
  today,
}: {
  byDay: Record<string, number>;
  today: string;
}) {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days = Array.from({ length: last }, (_, index) => {
    const date = `${today.slice(0, 8)}${String(index + 1).padStart(2, "0")}`;
    // A day of reversals only has nothing to draw.
    return { date, day: index + 1, cents: Math.max(0, byDay[date] ?? 0) };
  });
  const max = Math.max(...days.map((d) => d.cents));
  if (max === 0) return null;
  const best = days.find((d) => d.cents === max)!;
  const todayDay = Number(today.slice(8));
  return (
    <figure className="grid content-end gap-2">
      <figcaption className="text-sm text-white/75">
        Entrou por dia · melhor dia: {best.day}, com {money(best.cents)}
      </figcaption>
      <div aria-hidden="true" className="grid gap-1.5">
        <div className="flex h-32 items-end gap-[2px]">
          {days.map((d, index) => (
            <span
              key={d.date}
              className="group relative flex h-full flex-1 items-end"
            >
              <span
                className={cn(
                  "w-full rounded-t",
                  d.cents > 0
                    ? "bg-highlight group-hover:bg-white"
                    : "h-0.5 bg-white/25",
                )}
                style={
                  d.cents > 0
                    ? { height: `${Math.max(3, (d.cents / max) * 100)}%` }
                    : undefined
                }
              />
              <span
                className={cn(
                  "pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md bg-white px-2 py-1 text-xs font-semibold whitespace-nowrap text-[#2a0081] group-hover:block",
                  index < last / 2 ? "left-0" : "right-0",
                )}
              >
                Dia {d.day}: {money(d.cents)}
              </span>
            </span>
          ))}
        </div>
        <div className="relative h-4 text-xs text-white/75">
          <span className="absolute left-0">1</span>
          {todayDay > 2 && todayDay < last - 2 ? (
            <span
              className="absolute -translate-x-1/2 font-bold text-white"
              style={{ left: `${((todayDay - 0.5) / last) * 100}%` }}
            >
              hoje
            </span>
          ) : null}
          <span className="absolute right-0">{last}</span>
        </div>
      </div>
    </figure>
  );
}
