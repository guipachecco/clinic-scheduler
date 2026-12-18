"use client";

import { useEffect, useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { Icon } from "./icons";
import { CARD, StepHeader } from "./steps";

const PERCENT = [22, 45, 68, 86];

// Tela 3, "Lendo": shown while the read action runs. The steps move on a
// timer only as a cue (the server does them in one go); with reduced motion
// nothing spins or shimmers.
export function ReadingStep({
  from,
  count,
}: {
  // Where the calendar came from, for the first line.
  from: string;
  // Events in the file, counted in the browser; null for a link.
  count: number | null;
}) {
  const [step, setStep] = useState(1);
  useEffect(() => {
    const timer = setInterval(
      () => setStep((s) => Math.min(s + 1, PERCENT.length - 1)),
      900,
    );
    return () => clearInterval(timer);
  }, []);

  const items = [
    from,
    "Separados os horários de hoje em diante",
    "Reconhecendo clientes e serviços pelo nome…",
    "Procurando choques de horário",
  ];
  return (
    <div className="grid max-w-3xl gap-6">
      <StepHeader step={1} title="Lendo sua agenda…">
        Isso leva alguns segundos. Pode deixar a tela aberta.
      </StepHeader>
      <section aria-live="polite" className={cn(CARD, "grid gap-5 p-5 md:p-6")}>
        <div className="flex items-end justify-between gap-3">
          {count !== null ? (
            <div>
              <span className="font-heading text-[40px] leading-none font-extrabold [font-stretch:78%]">
                {count}
              </span>
              <span className="ml-2 text-muted-foreground">
                {count === 1
                  ? "compromisso no arquivo"
                  : "compromissos no arquivo"}
              </span>
            </div>
          ) : (
            <span className="font-heading text-[28px] leading-none font-extrabold [font-stretch:78%]">
              Lendo o link
            </span>
          )}
          <span className="text-sm font-semibold text-primary">
            {PERCENT[step]}%
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <span
            className="relative block h-full overflow-hidden rounded-full bg-[linear-gradient(90deg,var(--primary),#5a2be0)] transition-[width] duration-700 after:absolute after:inset-0 after:animate-[import-shine_1.4s_infinite] after:bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.45),transparent)] motion-reduce:transition-none motion-reduce:after:animate-none"
            style={{ width: `${PERCENT[step]}%` }}
          />
        </div>
        <ul className="grid gap-3">
          {items.map((text, i) => (
            <li
              key={text}
              className={cn(
                "flex items-center gap-2.5 text-sm",
                i > step && "text-muted-foreground",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex size-[22px] shrink-0 items-center justify-center rounded-full",
                  i < step && "bg-primary text-white",
                  i === step &&
                    "animate-spin border-[2.5px] border-primary border-r-transparent [animation-duration:.8s] motion-reduce:animate-none",
                  i > step && "border-2 border-border",
                )}
              >
                {i < step ? <Icon name="check" size={13} stroke={3} /> : null}
              </span>
              {text}
            </li>
          ))}
        </ul>
      </section>
      <div aria-hidden="true" className="grid gap-2">
        <Skeleton className="h-16 rounded-2xl bg-muted motion-reduce:animate-none" />
        <Skeleton className="h-16 rounded-2xl bg-muted opacity-70 motion-reduce:animate-none" />
        <Skeleton className="h-16 rounded-2xl bg-muted opacity-40 motion-reduce:animate-none" />
      </div>
    </div>
  );
}
