import { cn } from "@/lib/utils";

import { RiseIn } from "./motion";
import { pricingFor, type ShownPlan } from "./pricing";
import { displayClass, Float3D, Sticker } from "./ui";

// Per-plan look: Agenda is light, Completo is roxo-noite with yellow.
const LOOK: Record<
  ShownPlan["id"],
  { card: string; name: string; tag: string; button: string }
> = {
  agenda: {
    card: "bg-[#f7f5f8] text-[#1d1530]",
    name: "",
    tag: "bg-white text-[#2a0081] shadow-[0_6px_18px_-8px_rgba(29,21,48,0.3)]",
    button: "bg-[#2a0081] text-white focus-visible:ring-[#2a0081]/40",
  },
  completo: {
    card: "bg-[#14033a] text-white",
    name: "text-[#f5c700]",
    tag: "bg-[#f5c700] text-[#2a0081]",
    button: "bg-[#f5c700] text-[#2a0081] focus-visible:ring-white/60",
  },
};

// The plans and their prices. The launch price shows until the switch-over
// date. The switch relies on "/" being rendered per request (connection() in
// the root layout); caching "/" would break it.
export function PricingSection() {
  const { launch, plans } = pricingFor(new Date());

  return (
    <section
      aria-labelledby="landing-pricing"
      className="relative bg-white text-[#1d1530]"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <Sticker>Preços</Sticker>
        <h2
          id="landing-pricing"
          className={`${displayClass} mt-5 text-[clamp(2.75rem,10vw,4.75rem)]`}
        >
          Sem letra miúda.
        </h2>
        <p className="mt-4 max-w-xl text-lg text-[#1d1530]/70">
          Pra beleza, estética e saúde. Sem fidelidade, cancele quando quiser.
        </p>
        <ul className="mt-12 grid max-w-4xl gap-6 md:grid-cols-2">
          {plans.map((plan, index) => {
            const look = LOOK[plan.id];
            return (
              <li key={plan.id}>
                <RiseIn
                  testId="plan-card"
                  delay={index * 0.08}
                  className="h-full"
                >
                  <article
                    className={cn(
                      "relative flex h-full flex-col rounded-[1.75rem] p-7 shadow-[0_24px_50px_-30px_rgba(29,21,48,0.5)]",
                      look.card,
                    )}
                  >
                    {plan.id === "completo" ? (
                      <Float3D
                        name="gift-box"
                        size={112}
                        className="absolute -top-10 right-24 hidden w-24 sm:block"
                      />
                    ) : null}
                    <span
                      className={cn(
                        "absolute -top-3.5 right-6 rounded-full px-3 py-1 font-heading text-xs font-extrabold uppercase",
                        look.tag,
                      )}
                    >
                      {plan.audience}
                    </span>
                    <h3
                      className={cn(
                        displayClass,
                        "text-5xl sm:text-[3.25rem]",
                        look.name,
                      )}
                    >
                      {plan.name}
                    </h3>
                    <p className="mt-2 text-base leading-relaxed opacity-80">
                      {plan.description}
                    </p>
                    <div className="mt-4 min-h-6 text-base font-semibold opacity-60">
                      {plan.regularPrice ? (
                        <>
                          <span className="sr-only">De </span>
                          <s>
                            <span>{plan.regularPrice}</span>/mês
                          </s>
                        </>
                      ) : null}
                    </div>
                    <p className="font-heading leading-[0.9] font-extrabold">
                      {plan.regularPrice ? (
                        <span className="sr-only">por </span>
                      ) : null}
                      <span className="text-[clamp(3rem,15vw,4.5rem)] [font-stretch:80%]">
                        {plan.price}
                      </span>
                      <span className="ml-1 text-xl opacity-70">/mês</span>
                    </p>
                    <ul className="mt-5 mb-7 flex-1 space-y-2 text-base leading-snug">
                      {plan.includes.map((item) => (
                        <li key={item} className="flex gap-2.5">
                          <span
                            aria-hidden="true"
                            className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#c9b8ff] text-[11px] font-extrabold text-[#2a0081]"
                          >
                            ✓
                          </span>
                          {item}
                        </li>
                      ))}
                    </ul>
                    <a
                      href={plan.ctaHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        "inline-flex min-h-14 items-center justify-center rounded-full px-7 font-heading text-lg font-bold transition-transform duration-200 outline-none hover:-translate-y-0.5 focus-visible:ring-4",
                        look.button,
                      )}
                    >
                      {plan.ctaLabel}
                    </a>
                  </article>
                </RiseIn>
              </li>
            );
          })}
        </ul>
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Float3D name="wallet" size={56} className="w-14" />
          <Sticker>1º mês grátis</Sticker>
          {launch ? (
            <Sticker className="bg-[#f5c700] text-[#2a0081]">
              Preço de lançamento até 31/12: garanta esse preço por 12 meses
            </Sticker>
          ) : null}
        </div>
      </div>
    </section>
  );
}
