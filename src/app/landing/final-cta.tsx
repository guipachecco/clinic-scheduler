import { displayClass, Float3D, QuoteButton, Sticker, TalkButton } from "./ui";

// Step 6: the last call to ask for a quote, in a purple block with 3D icons.
export function FinalCta() {
  return (
    <section
      aria-labelledby="landing-final"
      className="relative bg-[#f5f5f7] px-4 pb-20 sm:px-6 lg:pb-28"
    >
      <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center overflow-hidden rounded-2xl bg-[#2a0081] px-6 py-16 text-center text-white sm:py-20 lg:py-24">
        <Float3D
          name="calender"
          size={176}
          className="absolute top-8 left-6 hidden w-36 sm:block lg:left-14 lg:w-44"
        />
        <Float3D
          name="tick"
          size={144}
          delay={-2}
          className="absolute top-12 right-6 hidden w-28 sm:block lg:right-16 lg:w-36"
        />
        <Float3D
          name="whatsapp"
          size={112}
          delay={-3}
          className="absolute right-24 bottom-8 hidden w-24 lg:block"
        />
        <Sticker className="relative text-[#f5c700]">Sem compromisso</Sticker>
        <h2
          id="landing-final"
          className={`${displayClass} relative mt-6 text-[clamp(3rem,12vw,6rem)]`}
        >
          Bora organizar
          <br />
          sua agenda<span className="text-[#f5c700]">?</span>
        </h2>
        <p className="relative mt-6 max-w-lg text-lg leading-relaxed text-white/85">
          Comece em poucos minutos, com o primeiro mês por R$ 5. Ou chame a
          gente no WhatsApp e conte como você atende.
        </p>
        <div className="relative mt-8 flex flex-wrap items-center gap-4">
          <QuoteButton tone="yellow" />
          <TalkButton tone="purple" className="bg-white text-[#2a0081]" />
        </div>
      </div>
    </section>
  );
}
