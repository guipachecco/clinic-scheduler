import { LossCalculator } from "./loss-calculator";
import { planCents } from "./pricing";
import { displayClass } from "./ui";

// The visitor's own numbers make the case for the price.
export function LossSection() {
  return (
    <section
      aria-labelledby="landing-loss"
      className="bg-[#f5c700] text-[#2a0081] dark:bg-[#1d1440] dark:text-white"
    >
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-16 lg:py-24">
        <div>
          <h2
            id="landing-loss"
            className={`${displayClass} text-[clamp(3rem,5.6vw,5rem)] dark:text-[#f5c700]`}
          >
            Quanto te custa um horário vazio?
          </h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed">
            Conte quem faltou, quem desmarcou em cima da hora e quem cansou de
            esperar resposta.
          </p>
        </div>
        <LossCalculator planCents={planCents("virgula").regularCents} />
      </div>
    </section>
  );
}
