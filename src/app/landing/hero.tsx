import { TurnedZ } from "./turned-z";
import { TwoEndings } from "./two-endings";
import { displayClass, TalkButton } from "./ui";

// The pain, the way out and one thing to do.
export function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-[#2a0081] text-white dark:bg-[#120a2e]">
      <TurnedZ className="-right-28 -bottom-24 w-[30rem] text-[#3b0fa3] lg:-top-10 lg:-right-16 lg:bottom-auto lg:w-[52rem] dark:text-[#22124f]" />
      <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-12 px-4 pt-10 pb-16 sm:px-6 lg:min-h-[min(50rem,calc(100svh-var(--site-header-h)))] lg:grid-cols-[1.25fr_1fr] lg:py-14">
        <div>
          <h1
            className={`${displayClass} text-[clamp(3.1rem,14.5vw,4.5rem)] leading-[0.9] lg:text-[clamp(4.5rem,6.9vw,6.4rem)]`}
          >
            Pare de perder cliente{" "}
            <span className="text-[#f5c700]">no WhatsApp.</span>
          </h1>
          <p className="mt-6 max-w-[33rem] text-lg leading-relaxed sm:text-xl">
            Você está atendendo e não consegue responder. Com a Zemana, a
            cliente vê o que está livre, marca sozinha pelo seu link e ainda
            recebe o lembrete um dia antes.
          </p>
          <TalkButton className="mt-8 max-sm:w-full">
            Quero minha agenda pronta
          </TalkButton>
          <p className="mt-5 text-base text-white/85">
            Primeiro mês grátis. A gente monta com você. Sem fidelidade.
          </p>
        </div>
        <div className="flex justify-center lg:justify-end">
          <TwoEndings />
        </div>
      </div>
    </section>
  );
}
