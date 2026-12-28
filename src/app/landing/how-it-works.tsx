import { cn } from "@/lib/utils";

import { ThemedShot } from "./themed-shot";
import { displayClass } from "./ui";

// The reminder in the client's WhatsApp, and the client's answer.
function ReminderChat() {
  return (
    <div
      aria-hidden="true"
      className="w-full max-w-[27rem] text-[17px] text-[#1d1530] dark:text-white"
    >
      <p className="mr-10 rounded-[26px_26px_26px_6px] bg-white p-5 leading-snug shadow-[0_2px_6px_#2a00811a] dark:bg-[#2f2360]">
        Oi, Júlia! Seu horário é amanhã, terça, às 14:00. Confirma?
        <span className="mt-1 block text-right text-xs text-[#1d1530]/70 dark:text-white/70">
          14:00
        </span>
      </p>
      <p className="mt-4 ml-auto w-fit rounded-[26px_26px_6px_26px] bg-[#c8f2cd] px-5 py-4 leading-snug shadow-[0_2px_6px_#2a00811a] dark:bg-[#14532d]">
        Confirmo! Até amanhã
      </p>
    </div>
  );
}

const STEPS = [
  {
    title: "A cliente escolhe o horário",
    text: "Seu link mostra só o que está livre, de dia ou de madrugada.",
    tone: "bg-[#c9b6ff] text-[#2a0081] dark:bg-[#2f2360] dark:text-white",
    scene: (
      <div className="mb-[-2.5rem] max-h-[27rem] w-full max-w-[19rem] overflow-hidden rounded-t-[28px] border-x-[7px] border-t-[7px] border-[#120a2e] bg-white">
        <ThemedShot
          name="marcar-celular"
          alt="Tela do celular em que a cliente escolhe o dia e o horário livre"
          width={780}
          height={1688}
          sizes="304px"
        />
      </div>
    ),
  },
  {
    title: "Cai na sua agenda",
    text: "Você vê o pedido e confirma com um toque.",
    tone: "bg-[#5b2ee0] text-white",
    scene: (
      <div className="w-full max-w-[20rem] overflow-hidden rounded-[18px] shadow-[0_24px_50px_#0b022b66]">
        <ThemedShot
          name="pedidos"
          alt="Pedidos de horário na agenda, com os botões Confirmar e Recusar"
          width={576}
          height={840}
          sizes="320px"
        />
      </div>
    ),
  },
  {
    title: "O lembrete sai sozinho",
    text: "Um dia antes, pelo WhatsApp. Ela confirma por ali.",
    tone: "bg-[#efe9ff] text-[#2a0081] dark:bg-[#1d1440] dark:text-white",
    scene: <ReminderChat />,
  },
];

// How a booking goes, in three steps. Only what the system does today.
export function HowItWorks() {
  return (
    <section
      id="como-funciona"
      aria-labelledby="landing-steps"
      className="scroll-mt-(--site-header-h) bg-white text-[#1d1530] dark:bg-[#120a2e] dark:text-white"
    >
      <div className="mx-auto w-full max-w-6xl px-4 pt-16 sm:px-6 lg:pt-24">
        <h2
          id="landing-steps"
          className={`${displayClass} max-w-4xl text-[clamp(3rem,6.6vw,5.75rem)] text-[#2a0081] dark:text-white`}
        >
          Ela marca enquanto você atende.
        </h2>
        <ol className="mt-10 grid gap-4 lg:grid-cols-3">
          {STEPS.map(({ title, text, tone, scene }) => (
            <li
              key={title}
              className={cn(
                "flex flex-col overflow-hidden rounded-[2rem] p-6 sm:p-7",
                tone,
              )}
            >
              <h3 className={`${displayClass} text-[2.4rem]`}>{title}</h3>
              <p className="mt-3 text-lg leading-snug">{text}</p>
              <div className="flex flex-1 items-center justify-center pt-8">
                {scene}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
