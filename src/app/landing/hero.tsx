import {
  displayClass,
  Float3D,
  Highlight,
  Mesh,
  QuoteButton,
  Sparkle,
  Sticker,
} from "./ui";

const TICKER = [
  "Agendamento online",
  "Agenda",
  "Fichas das clientes",
  "Financeiro",
  "Página da clínica",
  "Avaliações",
  "Fidelidade",
];

// The day on the phone in the hero. Made-up clients, only to show the app.
const DAY = [
  { time: "09:00", who: "Marina · Avaliação", now: true },
  { time: "10:30", who: "Pedro · Limpeza de pele" },
  { time: "14:00", who: "Júlia · Sobrancelha" },
  { time: "16:00", who: "Bianca · Massagem" },
  { time: "17:30", who: "Caio · Retorno" },
];

const WEEK = [
  ["SEG", "30"],
  ["TER", "1"],
  ["QUA", "2"],
  ["QUI", "3"],
  ["SEX", "4"],
];

// A white bubble floating beside the phone. Decorative: the phone says it.
function Bubble({
  className,
  dot,
  icon,
  title,
  text,
}: {
  className: string;
  dot: string;
  icon: string;
  title: string;
  text: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`landing-float absolute z-10 hidden items-center gap-2.5 rounded-2xl bg-white px-3.5 py-3 text-[13px] whitespace-nowrap text-[#1d1530] shadow-[0_20px_40px_-14px_rgba(29,21,48,0.35)] lg:flex ${className}`}
    >
      <span
        className={`grid size-8 place-items-center rounded-full font-extrabold text-white ${dot}`}
      >
        {icon}
      </span>
      <span className="leading-tight">
        <b className="block">{title}</b>
        {text}
      </span>
    </div>
  );
}

// The phone with today's agenda, tilted, with 3D icons around it.
function HeroPhone() {
  return (
    <div className="relative mx-auto w-[17rem] sm:w-[18.75rem]">
      <Float3D
        name="calender"
        size={144}
        className="absolute -top-8 -left-20 hidden w-32 sm:block lg:w-36"
      />
      <Float3D
        name="clock"
        size={112}
        delay={-2}
        className="absolute top-6 -right-24 hidden w-28 sm:block"
      />
      <Float3D
        name="star"
        size={80}
        delay={-4}
        className="absolute bottom-6 -left-14 hidden w-20 sm:block"
      />
      <Bubble
        className="top-28 -left-44"
        dot="bg-[#1e9e62]"
        icon="✓"
        title="Horário confirmado"
        text="Júlia · amanhã, 14:00"
      />
      <Bubble
        className="-right-36 bottom-28"
        dot="bg-[#2a0081]"
        icon="+"
        title="Novo agendamento"
        text="pelo seu link · 23:14"
      />
      <div
        aria-hidden="true"
        className="-rotate-6 rounded-[2.75rem] bg-[#14033a] p-3 shadow-[0_60px_80px_-30px_rgba(20,3,58,0.55)]"
      >
        <div className="min-h-[32rem] rounded-[2.1rem] bg-white px-4 pt-5 pb-6 text-[#1d1530]">
          <p className="text-xs text-[#1d1530]/60">Terça, 1 de dezembro</p>
          <p className={`${displayClass} text-[1.75rem]`}>Bom dia, Ana!</p>
          <ol className="mt-4 grid grid-cols-5 gap-1.5 text-center text-[11px]">
            {WEEK.map(([day, date]) => (
              <li
                key={day}
                className={
                  day === "TER"
                    ? "rounded-xl bg-[#2a0081] py-2 font-bold text-white"
                    : "rounded-xl bg-[#f3eff8] py-2"
                }
              >
                {day}
                <b className="block text-base">{date}</b>
              </li>
            ))}
          </ol>
          <ul className="mt-4 grid gap-2 text-[13px]">
            {DAY.map((slot) => (
              <li
                key={slot.time}
                className={
                  slot.now
                    ? "flex items-center justify-between rounded-2xl bg-[#14033a] px-3.5 py-3 text-white"
                    : "rounded-2xl bg-[#f3eff8] px-3.5 py-3"
                }
              >
                <span>
                  <b>{slot.time}</b> · {slot.who}
                </span>
                {slot.now ? (
                  <span className="rounded-full bg-[#f5c700] px-2 py-0.5 text-[11px] font-bold text-[#2a0081]">
                    agora
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// Step 1 of the story: the promise, the quote button and the phone with the
// day's agenda. Ends with the dark ticker band.
export function Hero() {
  return (
    <section className="relative overflow-hidden bg-[#f7f5f8] text-[#1d1530]">
      <Mesh className="-top-52 -right-56 size-[60rem]" />
      <div className="relative mx-auto grid w-full max-w-6xl gap-14 px-4 pt-10 pb-20 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pt-16 lg:pb-24">
        <div>
          <Sticker>Agenda online pra beleza e saúde</Sticker>
          <h1
            className={`${displayClass} mt-6 text-[clamp(3.6rem,15vw,6.5rem)]`}
          >
            Sua agenda, <Highlight>sem bagunça</Highlight>.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#1d1530]/75 sm:text-xl">
            A Zemana organiza os horários, as clientes e o caixa da sua clínica.
            Sua cliente marca pelo link, e você fica livre pra atender.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <QuoteButton />
            <a
              href="#como-funciona"
              className="inline-flex min-h-14 items-center gap-1.5 rounded-full bg-white px-6 font-heading text-base font-bold text-[#1d1530] shadow-[0_6px_22px_-10px_rgba(29,21,48,0.35)] outline-none focus-visible:ring-4 focus-visible:ring-[#2a0081]/40"
            >
              Ver como funciona
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M19 12l-7 7-7-7" />
              </svg>
            </a>
          </div>
          <p className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-[#1d1530]/65">
            <span>✓ 1º mês grátis</span>
            <span>✓ Sem fidelidade</span>
            <span>✓ Funciona no celular</span>
          </p>
        </div>
        <HeroPhone />
      </div>

      {/* Decorative: the same items are in the features section. */}
      <div
        aria-hidden="true"
        className="relative overflow-hidden bg-[#14033a] py-4 text-white"
      >
        {/* Under reduced motion: a short, still row that fits a 360 px phone. */}
        <div
          data-testid="ticker-static"
          className={`${displayClass} mx-auto hidden w-fit items-center justify-center gap-3 text-xl whitespace-nowrap motion-reduce:flex sm:gap-5 sm:text-3xl`}
        >
          Agenda
          <Sparkle className="size-4 text-[#f5c700] sm:size-5" />
          Fichas
          <Sparkle className="size-4 text-[#f5c700] sm:size-5" />
          Financeiro
        </div>
        <div className="landing-ticker flex w-max motion-reduce:hidden">
          {[0, 1].map((copy) => (
            <ul key={copy} className="flex shrink-0 items-center">
              {TICKER.map((item) => (
                <li
                  key={item}
                  className={`${displayClass} flex items-center gap-6 pr-6 text-2xl whitespace-nowrap sm:text-3xl`}
                >
                  {item}
                  <Sparkle className="size-5 text-[#f5c700]" />
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
