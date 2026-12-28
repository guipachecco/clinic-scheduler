"use client";

import { Check } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import "./footer-mess.css";
import { displayClass, TalkButton } from "./ui";

// Invented notes. `phone` and `desk` say where each one falls: x in % of the
// stage, y in rem, and the turn in degrees.
const NOTES = [
  {
    mess: "Camila, unha... 9h ou 10h?",
    when: "Seg 09:00",
    who: "Camila",
    what: "Manicure",
    tone: "bg-[#fff4c2] text-[#2a0081]",
    phone: [-3, 1, -9],
    desk: [-1, 3, -11],
  },
  {
    mess: "Rafael remarcou DE NOVO",
    when: "Seg 10:30",
    who: "Rafael",
    what: "Corte e barba",
    tone: "bg-[#c9b6ff] text-[#2a0081]",
    phone: [45, 0, 8],
    desk: [15, 9, 8],
  },
  {
    mess: "Oi! Tem horário hoje?",
    when: "Ter 14:00",
    who: "Júlia",
    what: "Limpeza de pele",
    tone: "bg-[#c8f2cd] text-[#1d1530]",
    phone: [22, 6, -5],
    desk: [30, 1, 13],
  },
  {
    mess: "Fisio do Marcos: que dia??",
    when: "Qua 08:00",
    who: "Marcos",
    what: "Fisioterapia",
    tone: "bg-[#f5c700] text-[#2a0081]",
    phone: [54, 9.5, 13],
    desk: [41, 11, -9],
  },
  {
    mess: "Cadê o caderno?",
    when: "Qua 16:00",
    who: "Bia",
    what: "Sobrancelha",
    tone: "bg-white text-[#1d1530]",
    phone: [-4, 12.5, 7],
    desk: [55, 2.5, -6],
  },
  {
    mess: "Treino do Tiago, 7h (confirmar!)",
    when: "Qui 07:00",
    who: "Tiago",
    what: "Personal",
    tone: "bg-[#5b2ee0] text-white",
    phone: [40, 16, -10],
    desk: [66, 10, 12],
  },
  {
    mess: "A Lívia pagou o sinal?",
    when: "Sex 11:00",
    who: "Lívia",
    what: "Coloração",
    tone: "bg-[#fff4c2] text-[#2a0081]",
    phone: [4, 21, -13],
    desk: [77, 1, -12],
  },
  {
    mess: "Ana sumiu, ligar",
    when: "Sáb 15:00",
    who: "Ana",
    what: "Massagem",
    tone: "bg-[#c9b6ff] text-[#2a0081]",
    phone: [50, 23, 6],
    desk: [4, 13.5, 6],
  },
];

// The slogan as a toy: the notes fall in a mess and the dot of the giant
// "zemana." puts them in order.
export function FooterMess() {
  const stage = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"up" | "mess" | "tidy">("mess");
  const [presses, setPresses] = useState(0);
  const tidy = state === "tidy";

  // The notes wait above the footer until it shows up. Without JS, or when it
  // is already in view, they are simply there.
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) observer.disconnect();
        setState((now) =>
          now === "tidy" ? now : entry.isIntersecting ? "mess" : "up",
        );
      },
      { threshold: 0.35 },
    );
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);

  function press() {
    setState(tidy ? "mess" : "tidy");
    setPresses((n) => n + 1);
  }

  return (
    <div>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <h2
          aria-live="polite"
          className={`${displayClass} text-[clamp(2.75rem,6vw,5rem)] leading-[0.92]`}
        >
          Sua agenda{" "}
          <span className={cn("block", tidy && "text-[#f5c700]")}>
            {tidy ? "com a Zemana." : "hoje."}
          </span>
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={press}
            className={cn(
              "inline-flex min-h-13 cursor-pointer items-center justify-center gap-3 rounded-full px-6 font-heading font-bold outline-none focus-visible:ring-3 focus-visible:ring-white/60",
              tidy
                ? "ring-2 ring-white/40 ring-inset"
                : "bg-white text-[#2a0081]",
            )}
          >
            {tidy ? null : (
              <span className="size-3.5 rounded-full bg-[#f5c700]" />
            )}
            {tidy ? "Bagunçar de novo" : "Pôr ponto final nisso"}
          </button>
          <TalkButton>
            {tidy ? "Quero a minha assim" : "Falar no WhatsApp"}
          </TalkButton>
        </div>
      </div>

      <div
        ref={stage}
        data-state={state}
        data-testid="footer-mess"
        aria-hidden="true"
        className="fm-stage relative z-10 mt-10 select-none lg:mt-14"
      >
        {NOTES.map((note, i) => (
          <div
            key={note.who}
            className={cn(
              "fm-note absolute top-0 left-0 overflow-hidden rounded-2xl shadow-[0_14px_30px_#0b022b55]",
              tidy ? "bg-white text-[#1d1530]" : note.tone,
            )}
            style={
              {
                "--i": i,
                "--px": note.phone[0],
                "--py": note.phone[1],
                "--turn": `${note.phone[2]}deg`,
                "--dx": note.desk[0],
                "--dy": note.desk[1],
                "--pcol": i % 2,
                "--prow": Math.floor(i / 2),
                "--dcol": i % 4,
                "--drow": Math.floor(i / 4),
              } as CSSProperties
            }
          >
            <p
              className={cn(
                "absolute inset-0 p-4 font-heading text-lg leading-tight font-bold transition-opacity duration-300 lg:p-5 lg:text-2xl",
                tidy && "opacity-0",
              )}
            >
              {note.mess}
            </p>
            <div
              className={cn(
                "absolute inset-0 flex flex-col justify-between border-l-6 border-[#5b2ee0] p-3 transition-opacity duration-300 lg:p-4",
                !tidy && "opacity-0",
              )}
            >
              <p className="flex items-center justify-between font-heading font-bold text-[#5b2ee0] lg:text-xl">
                {note.when}
                <Check className="size-5 rounded-full bg-[#c8f2cd] p-1 text-[#14532d] lg:size-6" />
              </p>
              <p className="text-sm leading-tight lg:text-base">
                <b>{note.who}</b>
                <br />
                {note.what}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* The name of the brand; its dot is the button. */}
      <div className="relative mt-8 aspect-[1454/234] w-full lg:mt-6">
        <div
          role="img"
          aria-label="Zemana"
          className="absolute inset-0 bg-current [mask:url(/marca/zemana-nome.webp)_0_0/100%_100%_no-repeat]"
        />
        <span
          key={presses}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-[67.3%] left-[93.9%] -z-10 aspect-[88/77] w-[6%] rounded-[50%]",
            presses ? "fm-wave bg-[#5b2ee0]" : "fm-call bg-[#f5c700]",
          )}
        />
        {/* Same action as the button above, so readers get only that one. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={press}
          data-testid="footer-dot"
          className="absolute top-[67.3%] left-[93.9%] z-20 aspect-[88/77] w-[6%] cursor-pointer rounded-[50%] bg-[#f5c700] transition-transform duration-300 before:absolute before:-inset-3 hover:scale-125 active:scale-75"
        />
      </div>
    </div>
  );
}
