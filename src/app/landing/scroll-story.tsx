import Image from "next/image";

import { RiseIn } from "./motion";
import { displayClass, Sticker } from "./ui";

// Antes e depois: o calendário de papel cheio de problema e o celular com a
// Zemana resolvendo. Objetos 3D do 3dicons.co (crédito no rodapé). RiseIn
// deixa tudo visível no HTML do servidor (sem JavaScript também).

const BEFORE = [
  "Horário duplicado",
  "Rasura na terça",
  "“Tem horário amanhã?”",
];
const AFTER = [
  "Horário confirmado",
  "Lembrete enviado",
  "Cliente marcou pelo link",
];

function Scene({
  label,
  image,
  alt,
  items,
  good,
}: {
  label: string;
  image: string;
  alt: string;
  items: string[];
  good: boolean;
}) {
  return (
    <figure className="rounded-2xl border border-[#e7e7ec] bg-white p-6 sm:p-8">
      <figcaption>
        <Sticker
          className={`px-3 py-1 ${good ? "bg-[#ece8f7]" : "bg-[#f5f5f7] text-[#111018]"}`}
        >
          {label}
        </Sticker>
      </figcaption>
      <div className="mt-4 grid items-center gap-6 sm:grid-cols-[1fr_1.1fr]">
        <RiseIn>
          <Image
            src={image}
            alt={alt}
            width={500}
            height={500}
            className="landing-float mx-auto w-full max-w-[15rem]"
          />
        </RiseIn>
        <ul className="grid gap-2.5">
          {items.map((text, i) => (
            <li key={text}>
              <RiseIn
                delay={0.15 + i * 0.12}
                className="flex items-center gap-2.5 rounded-xl border border-[#e7e7ec] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#16151c] shadow-[0_1px_3px_rgba(16,16,24,0.08)]"
              >
                <span
                  aria-hidden="true"
                  className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ${good ? "bg-[#1f9d55]" : "bg-[#d93b3b]"}`}
                >
                  {good ? "✓" : "!"}
                </span>
                <span>{text}</span>
              </RiseIn>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

export function ScrollStory() {
  return (
    <section
      id="como-funciona"
      data-testid="scroll-story"
      className="relative scroll-mt-4 bg-white text-[#16151c]"
    >
      <div className="mx-auto w-full max-w-6xl px-4 pt-20 pb-24 sm:px-6 lg:pt-28 lg:pb-32">
        <Sticker>Antes e depois da Zemana</Sticker>
        <h2
          className={`${displayClass} mt-6 max-w-4xl text-[clamp(2.6rem,9vw,5.5rem)]`}
        >
          Do caderno rasurado pra{" "}
          <span className="text-[#2a0081]">agenda que se cuida</span>.
        </h2>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#16151c]/70">
          A agenda de papel enche de rabisco, o mesmo horário vai pra duas
          clientes e o WhatsApp não para de vibrar. A Zemana põe ordem nisso.
        </p>
        <div className="mt-14 grid gap-6 md:grid-cols-2">
          <Scene
            label="Antes: caderno e rasura"
            image="/landing/3d-clay/calendario-cor.webp"
            alt="Calendário de papel"
            items={BEFORE}
            good={false}
          />
          <Scene
            label="Com a Zemana"
            image="/landing/3d-clay/celular-premium.webp"
            alt="Celular com a Zemana"
            items={AFTER}
            good
          />
        </div>
      </div>
    </section>
  );
}
