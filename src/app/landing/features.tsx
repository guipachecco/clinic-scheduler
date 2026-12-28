import { RiseIn } from "./motion";
import { displayClass } from "./ui";

// Only what the system already does. What depends on the plan says so.
const CHANGES = [
  {
    before: "Horário no caderno, recado perdido no celular",
    title: "Tudo numa agenda só",
    text: "Com a ficha e o histórico de cada cliente.",
  },
  {
    before: "A cliente esquece e não aparece",
    title: "Lembrete um dia antes",
    text: "Chega no WhatsApp dela, e ela confirma por ali.",
  },
  {
    before: "Marcou, sumiu e o horário ficou vazio",
    title: "Sinal por Pix na hora de marcar",
    text: "Nos planos Ponto e Ponto Final.",
  },
  {
    before: "Fim do mês e você não sabe quanto entrou",
    title: "Caixa com entrada e saída",
    text: "Nos planos Ponto e Ponto Final.",
  },
];

// Today against with Zemana, line by line.
export function Features() {
  return (
    <section
      aria-labelledby="landing-features"
      className="bg-white text-[#1d1530] dark:bg-[#120a2e] dark:text-white"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <h2
          id="landing-features"
          className={`${displayClass} text-[clamp(3rem,6.6vw,5.75rem)] text-[#2a0081] dark:text-white`}
        >
          O que muda no seu dia.
        </h2>
        <ul className="mt-10 grid gap-4">
          {CHANGES.map(({ before, title, text }) => (
            <li key={title}>
              <RiseIn
                testId="feature-card"
                className="grid overflow-hidden rounded-3xl md:grid-cols-[1fr_1.35fr]"
              >
                <p className="flex flex-col justify-center bg-[#f1eff5] px-6 py-5 text-lg leading-snug md:px-8 dark:bg-[#1d1440]">
                  <b className="mb-1 text-sm text-[#1d1530]/70 dark:text-white/70">
                    Hoje
                  </b>
                  {before}
                </p>
                <div className="bg-[#5b2ee0] px-6 py-6 text-white md:px-8 md:py-8">
                  <b className="text-sm text-[#f5c700]">Com a Zemana</b>
                  <h3
                    className={`${displayClass} mt-1 text-[2rem] md:text-[2.6rem]`}
                  >
                    {title}
                  </h3>
                  <p className="mt-2 text-lg leading-snug">{text}</p>
                </div>
              </RiseIn>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
