import { TurnedZ } from "./turned-z";
import { displayClass, TalkButton } from "./ui";

const STEPS = [
  ["Você chama no WhatsApp", "Conta o que faz, quanto cobra e quando atende."],
  ["A gente monta com você", "Serviços, preços, horários e a sua página."],
  ["Você põe o link na bio", "As clientes já podem marcar por ele."],
];

// Takes away the fear of setting it all up.
export function StartSteps() {
  return (
    <section
      aria-labelledby="landing-start"
      className="relative isolate overflow-hidden bg-[#2a0081] text-white dark:bg-[#1d1440]"
    >
      <TurnedZ className="-right-32 -bottom-28 w-[28rem] text-[#3b0fa3] lg:top-6 lg:right-0 lg:bottom-auto lg:w-[36rem] dark:text-[#2b1c66]" />
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <h2
          id="landing-start"
          className={`${displayClass} max-w-3xl text-[clamp(3rem,6.6vw,5.75rem)]`}
        >
          Você não configura nada sem ajuda.
        </h2>
        <ol className="mt-12 grid gap-8 md:grid-cols-3">
          {STEPS.map(([title, text], index) => (
            <li key={title} className="border-t-4 border-[#f5c700] pt-5">
              <span
                aria-hidden="true"
                className={`${displayClass} text-6xl text-[#f5c700]`}
              >
                {index + 1}
              </span>
              <h3 className="mt-3 font-heading text-2xl font-bold">{title}</h3>
              <p className="mt-2 text-lg leading-relaxed text-white/85">
                {text}
              </p>
            </li>
          ))}
        </ol>
        <TalkButton className="mt-12 max-sm:w-full">
          Começar pelo WhatsApp
        </TalkButton>
      </div>
    </section>
  );
}
