import "@fontsource-variable/bricolage-grotesque/wdth.css";

import { Check } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { TurnedZ } from "@/app/landing/turned-z";
import { displayClass } from "@/app/landing/ui";
import { BrandImage } from "@/components/brand-image";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTheme } from "@/lib/theme-server";
import { cn } from "@/lib/utils";

import "./sign-in-frame.css";

type Note = { mess: string; when: string; who: string; what: string };

// Invented notes: what a client has to remember, and what an owner does.
const NOTES: Record<"client" | "panel", Note[]> = {
  client: [
    {
      mess: "A unha era quinta?",
      when: "Qui 14:00",
      who: "Manicure",
      what: "Studio Aurora",
    },
    {
      mess: "Corte... 10h ou 10h30?",
      when: "Sáb 10:30",
      who: "Corte",
      what: "Barbearia do Léo",
    },
    {
      mess: "Ver o dia da fisio!!",
      when: "Seg 08:00",
      who: "Fisioterapia",
      what: "Clínica Passo",
    },
  ],
  panel: [
    {
      mess: "Camila, 9h ou 10h?",
      when: "09:00",
      who: "Camila",
      what: "Manicure",
    },
    {
      mess: "Rafael remarcou DE NOVO",
      when: "10:30",
      who: "Rafael",
      what: "Corte e barba",
    },
    {
      mess: "Júlia confirmou?",
      when: "14:00",
      who: "Júlia",
      what: "Limpeza de pele",
    },
  ],
};

// How each note lies in the mess: colour, x in % of the stage, y in rem, turn.
const THROWN = [
  { tone: "bg-[#fff4c2] text-[#2a0081]", x: 0, y: 1.5, turn: -9 },
  { tone: "bg-[#c9b6ff] text-[#2a0081]", x: 30, y: 0, turn: 7 },
  { tone: "bg-[#f5c700] text-[#2a0081]", x: 63, y: 2, turn: -6 },
];

// The frame of every sign-in page, for clients and for the panel: the brand's
// purple with a headline and the notes, and the form on a sheet. On phones
// the purple is a band on top and the notes stay out, to keep the form high.
export async function SignInFrame({
  notes,
  lines,
  children,
}: {
  notes: keyof typeof NOTES;
  // The headline: the second line is yellow.
  lines: [string, string];
  children: React.ReactNode;
}) {
  const theme = await getTheme();
  return (
    <div className="sign-in relative isolate flex min-h-svh flex-1 flex-col overflow-clip bg-[#2a0081] text-white lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] dark:bg-[#120a2e]">
      <TurnedZ className="-top-28 -right-24 w-[24rem] text-[#3b0fa3] lg:-top-16 lg:right-auto lg:-left-24 lg:w-[54rem] dark:text-[#22124f]" />
      <ThemeToggle
        initialTheme={theme}
        className="absolute top-4 right-4 z-10 border-white/25 bg-transparent text-white hover:bg-white/10 focus-visible:ring-white focus-visible:ring-offset-0 lg:top-6 lg:right-6 lg:border-border lg:text-foreground lg:hover:bg-accent lg:focus-visible:ring-ring"
      />
      {/* Sticky: a form taller than the screen (signup) scrolls past it. */}
      <div className="flex flex-col gap-6 px-5 pt-5 pb-7 lg:sticky lg:top-0 lg:h-svh lg:justify-between lg:gap-10 lg:px-12 lg:py-10 xl:px-16">
        <Link
          href="/"
          aria-label="Zemana, página inicial"
          className="w-fit rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-white/60"
        >
          <BrandImage kind="horizontal" size={140} onBrand />
        </Link>
        <div aria-hidden="true" className="lg:pb-6">
          <p
            className={cn(
              displayClass,
              "text-[2.5rem] leading-[0.92] lg:text-[clamp(4rem,6.2vw,6.5rem)]",
            )}
          >
            {lines[0]}
            <span className="block text-[#f5c700]">{lines[1]}</span>
          </p>
          <div className="si-stage relative mt-12 max-lg:hidden">
            {NOTES[notes].map((note, i) => (
              <div
                key={note.who}
                className={cn(
                  "si-note absolute top-0 left-0 h-32 overflow-hidden rounded-2xl shadow-[0_14px_30px_#0b022b55]",
                  THROWN[i].tone,
                )}
                style={
                  {
                    "--i": i,
                    "--x": THROWN[i].x,
                    "--y": THROWN[i].y,
                    "--turn": `${THROWN[i].turn}deg`,
                  } as CSSProperties
                }
              >
                <p className="si-mess absolute inset-0 p-4 font-heading text-xl leading-tight font-bold">
                  {note.mess}
                </p>
                <div className="si-tidy absolute inset-0 flex flex-col justify-between border-l-6 border-[#5b2ee0] p-3.5">
                  <p className="flex items-center justify-between font-heading text-lg font-bold text-[#5b2ee0]">
                    {note.when}
                    <Check className="size-6 rounded-full bg-[#c8f2cd] p-1 text-[#14532d]" />
                  </p>
                  <p className="text-sm leading-tight">
                    <b className="text-base">{note.who}</b>
                    <br />
                    {note.what}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <main className="flex flex-1 flex-col rounded-t-[2rem] bg-card px-5 pt-7 pb-10 text-foreground lg:rounded-none lg:rounded-l-[3rem] lg:px-10 lg:pt-[max(6rem,16vh)] lg:pb-16 [&_[data-slot=button][type=submit]]:h-13 [&_[data-slot=button][type=submit]]:rounded-full [&_[data-slot=button][type=submit]]:text-base [&_[data-slot=input]]:h-13 [&_[data-slot=input]]:rounded-xl [&_[data-slot=input]]:text-base">
        <div className="mx-auto flex w-full max-w-md flex-col gap-6">
          {children}
        </div>
      </main>
    </div>
  );
}

export function SignInTitle({
  children,
  description,
}: {
  children: React.ReactNode;
  description?: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <h1 className={`${displayClass} text-4xl lg:text-5xl`}>{children}</h1>
      {description ? (
        <p className="text-muted-foreground lg:text-lg">{description}</p>
      ) : null}
    </div>
  );
}

// The site's "Entrar" leads everyone to the clients' page, so both sign-ins
// open with the way to the other one.
export function SignInSwitch({ here }: { here: "client" | "panel" }) {
  const option = (active: boolean) =>
    cn(
      "flex min-h-11 items-center justify-center rounded-full px-3 text-center text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
      active
        ? "bg-[#2a0081] text-white dark:bg-[#5b2ee0]"
        : "text-foreground hover:bg-foreground/5",
    );
  return (
    <nav
      aria-label="Quem está entrando"
      className="grid grid-cols-2 gap-1 rounded-full bg-[#efe9ff] p-1 dark:bg-[#120a2e]"
    >
      <Link
        href="/entrar"
        aria-current={here === "client" ? "page" : undefined}
        className={option(here === "client")}
      >
        Sou cliente
      </Link>
      <Link
        href="/admin/entrar"
        aria-current={here === "panel" ? "page" : undefined}
        className={option(here === "panel")}
      >
        Sou profissional
      </Link>
    </nav>
  );
}
