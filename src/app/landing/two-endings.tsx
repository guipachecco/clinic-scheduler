"use client";

import { Check, Rewind } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";

import { cn } from "@/lib/utils";

import "./footer-mess.css"; // the dot's pulse

// The sale that gets lost every day, as the owner sees it on her phone.
const CHAT: { time: string; text: string; mine?: boolean }[] = [
  { time: "14:02", text: "Oi! Tem horário hoje?" },
  { time: "14:31", text: "Oii?" },
  { time: "15:10", text: "Deixa, já marquei em outro lugar. Obrigada!" },
  {
    time: "16:05",
    text: "Oi! Desculpa, estava atendendo. Tenho às 17h",
    mine: true,
  },
];

// The clock of the card, in minutes: 14:02 and 16:05.
const START = 14 * 60 + 2;
const END = 16 * 60 + 5;
const REWIND_MS = 1500;
const REPLAY_MS = 3000;

const hers =
  "w-fit max-w-[86%] rounded-[22px_22px_22px_6px] bg-white px-4 py-3 dark:bg-[#2f2360]";
const mine =
  "ml-auto w-fit max-w-[86%] rounded-[22px_22px_6px_22px] bg-[#c8f2cd] px-4 py-3 dark:bg-[#14532d]";

function wait(seconds: number) {
  return { "--wait": `${seconds}s` } as CSSProperties;
}

function Time({ children }: { children: string }) {
  return (
    <span className="mt-1 block text-right text-xs text-[#1d1530]/70 dark:text-white/70">
      {children}
    </span>
  );
}

// The same afternoon twice: the client lost in the chat and, once the dot is
// pressed and the clock goes back, the client who books by the link. Nothing
// answers the owner's WhatsApp by itself, so the second story has no robot.
export function TwoEndings() {
  const [phase, setPhase] = useState<"lost" | "rewind" | "won">("lost");
  const [clock, setClock] = useState(END);
  const won = phase === "won";

  useEffect(() => {
    if (phase === "lost") return;
    const back = phase === "rewind";
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const done = Math.min(
        Math.max(now - start, 0) / (back ? REWIND_MS : REPLAY_MS),
        1,
      );
      setClock(Math.round(START + (END - START) * (back ? 1 - done : done)));
      if (done < 1) frame = requestAnimationFrame(tick);
      else if (back) setPhase("won");
    });
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  function press() {
    if (phase === "rewind") return;
    if (won) {
      setClock(END);
      setPhase("lost");
      return;
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase(still ? "won" : "rewind");
  }

  return (
    <div className="w-full max-w-[27rem]">
      <div aria-hidden="true" data-testid="two-endings" data-phase={phase}>
        <div className="rounded-[2rem] bg-[#efe9ff] p-4 text-[#1d1530] shadow-[0_30px_70px_#0b022b80] sm:p-6 dark:bg-[#1d1440] dark:text-white">
          <p className="mb-5 flex items-center gap-3 border-b border-[#2a0081]/12 pb-4 font-heading text-lg font-bold dark:border-white/15">
            <span className="grid size-11 place-items-center rounded-full bg-[#5b2ee0] text-white">
              C
            </span>
            Cliente nova
            <span
              className={cn(
                "ml-auto flex items-center gap-2 rounded-full px-3 py-1 tabular-nums transition-colors",
                phase === "rewind" && "bg-[#f5c700] text-[#2a0081]",
              )}
            >
              {phase === "rewind" ? (
                <Rewind className="size-4 fill-current" />
              ) : null}
              {Math.floor(clock / 60)}:{String(clock % 60).padStart(2, "0")}
            </span>
          </p>
          {/* Both stories share one cell, so the card never changes size. */}
          <div className="grid text-[17px] leading-snug sm:text-lg">
            <div
              className={cn(
                "grid content-start gap-3 [grid-area:1/1]",
                won && "invisible",
              )}
            >
              {CHAT.map((message, index) => (
                <p
                  key={message.time}
                  className={cn(
                    message.mine ? mine : hers,
                    phase === "lost" && "lp-msg",
                    phase === "rewind" && "lp-gone",
                  )}
                  style={wait(
                    phase === "rewind"
                      ? 0.15 + (CHAT.length - 1 - index) * 0.32
                      : 0.4 + index * 0.9,
                  )}
                >
                  {message.text}
                  <Time>{message.time}</Time>
                </p>
              ))}
            </div>
            <div
              className={cn(
                "grid content-between gap-3 [grid-area:1/1]",
                !won && "invisible",
              )}
            >
              <div className={cn(hers, won && "lp-msg")} style={wait(0.1)}>
                Ela abre o seu link
                <span className="mt-2.5 flex gap-2 text-base font-bold tabular-nums">
                  <span className="rounded-full px-3 py-1 ring-1 ring-current/25 ring-inset">
                    15:30
                  </span>
                  <span className="rounded-full bg-[#5b2ee0] px-3 py-1 text-white">
                    17:00
                  </span>
                  <span className="rounded-full px-3 py-1 ring-1 ring-current/25 ring-inset">
                    18:15
                  </span>
                </span>
                <Time>14:02</Time>
              </div>
              <p className={cn(hers, won && "lp-msg")} style={wait(0.9)}>
                E marca sozinha: <b>manicure, hoje às 17:00</b>
                <Time>14:03</Time>
              </p>
              <p
                className={cn(
                  "text-center text-base text-[#1d1530]/75 dark:text-white/75",
                  won && "lp-msg",
                )}
                style={wait(1.8)}
              >
                Você continua atendendo
              </p>
              <p className={cn(mine, won && "lp-msg")} style={wait(2.9)}>
                <span className="flex items-center gap-2">
                  <Check className="size-5 shrink-0" />
                  Você confirma com um toque
                </span>
                <Time>16:05</Time>
              </p>
            </div>
          </div>
        </div>
        <p
          key={won ? "won" : "lost"}
          className={cn(
            "relative mx-auto -mt-3 w-fit rounded-2xl bg-[#f5c700] px-6 py-3 font-heading text-xl font-bold text-[#2a0081]",
            phase === "rewind" ? "lp-gone" : "lp-msg",
          )}
          style={wait(phase === "rewind" ? 0 : won ? 3.5 : 4.2)}
        >
          {won ? "17:00 é da cliente nova" : "17:00 ficou vazio"}
        </p>
      </div>

      <p role="status" className="sr-only">
        {won
          ? "Com a Zemana, a cliente abre o seu link às 14:02, vê os horários livres e marca manicure às 17:00 sozinha. Você confirma com um toque quando termina de atender."
          : ""}
      </p>
      <button
        type="button"
        onClick={press}
        aria-disabled={phase === "rewind"}
        className="group mx-auto mt-4 flex min-h-12 cursor-pointer items-center gap-4 rounded-full px-5 font-heading text-lg font-bold outline-none focus-visible:ring-3 focus-visible:ring-white/60"
      >
        <span className="relative size-5">
          {phase === "lost" ? (
            <span className="fm-call absolute inset-0 rounded-full bg-[#f5c700]" />
          ) : null}
          <span className="absolute inset-0 rounded-full bg-[#f5c700] transition-transform group-hover:scale-125 group-active:scale-75" />
        </span>
        <span className="underline decoration-white/40 decoration-2 underline-offset-6 group-hover:decoration-current">
          {won ? "Ver como é hoje" : "E se fosse com a Zemana?"}
        </span>
      </button>
    </div>
  );
}
