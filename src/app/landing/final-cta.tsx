import { TurnedZ } from "./turned-z";
import { displayClass, TalkButton } from "./ui";

// The last call: the slogan and one button.
export function FinalCta() {
  return (
    <section
      aria-labelledby="landing-final"
      className="relative isolate overflow-hidden bg-[#f5c700] text-[#2a0081] dark:bg-[#2a0081] dark:text-white"
    >
      <TurnedZ
        dot="#5b2ee0"
        className="-right-28 -bottom-40 w-[24rem] text-[#ffd84d] lg:top-10 lg:-right-10 lg:bottom-auto lg:w-[34rem] dark:text-[#3b0fa3]"
      />
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <h2
          id="landing-final"
          className={`${displayClass} max-w-4xl text-[clamp(3.6rem,9.5vw,8.5rem)] leading-[0.88] dark:text-[#f5c700]`}
        >
          Ponto final na sua bagunça.
        </h2>
        <p className="mt-7 max-w-md text-xl leading-relaxed">
          O primeiro mês é grátis. Se não servir, é só não continuar.
        </p>
        <TalkButton tone="purple" className="mt-7 max-sm:w-full">
          Quero minha agenda pronta
        </TalkButton>
      </div>
    </section>
  );
}
