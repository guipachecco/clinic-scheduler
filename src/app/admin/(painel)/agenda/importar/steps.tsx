import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { Icon } from "./icons";

const NAMES = ["Trazer a agenda", "Conferir", "Pronto"] as const;

// Trazer a agenda → Conferir → Pronto: the current one in yellow, the done
// ones in purple with a check. On narrow phones only the current name shows.
export function Steps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol
      aria-label={`Passo ${current} de 3`}
      className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"
    >
      {NAMES.map((name, i) => {
        const step = i + 1;
        const done = step < current;
        const on = step === current;
        return (
          <Fragment key={name}>
            {i > 0 ? (
              <li
                aria-hidden="true"
                className={cn(
                  "h-0 w-4 border-t-[1.5px]",
                  step <= current
                    ? "border-solid border-primary"
                    : "border-dashed border-border",
                )}
              />
            ) : null}
            <li
              aria-current={on ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 whitespace-nowrap",
                on && "text-foreground",
                done && "text-primary",
              )}
            >
              <span
                className={cn(
                  "inline-flex size-[26px] items-center justify-center rounded-full border-[1.5px] border-border bg-card text-xs font-extrabold text-muted-foreground",
                  on &&
                    "border-highlight bg-highlight text-highlight-foreground shadow-[0_0_0_4px_rgb(245_199_0/0.25)]",
                  done && "border-primary bg-primary text-white",
                )}
              >
                {done ? <Icon name="check" size={14} stroke={3} /> : step}
              </span>
              <span className={on ? undefined : "max-[520px]:sr-only"}>
                {name}
              </span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

// "← Agenda" and the steps on one line, then the screen title.
export function StepHeader({
  step,
  title,
  children,
}: {
  step: 1 | 2 | 3;
  title?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/agenda"
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          ← Agenda
        </Link>
        <Steps current={step} />
      </div>
      {title ? (
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight md:text-3xl">
            {title}
          </h1>
          <p className="text-muted-foreground">{children}</p>
        </div>
      ) : null}
    </div>
  );
}

// The panel's raised card (Agenda shortcuts, summaries).
export const CARD =
  "rounded-[1.5rem] border border-foreground/5 bg-card shadow-[0_18px_40px_-28px_rgba(20,3,58,0.45)]";

// Small pill labels of the draft.
export const PILL =
  "inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold";
export const PILL_TONES = {
  purple: "bg-primary/8 text-primary",
  ok: "bg-[#25d366]/15 text-[#13883f]",
  warn: "bg-highlight/28 text-[#5c4300]",
  clash: "bg-[#b3261e]/10 text-[#b3261e]",
  neutral: "bg-muted text-muted-foreground",
} as const;

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}
