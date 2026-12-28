import { cn } from "@/lib/utils";

import { RiseIn } from "./motion";
import { COMPARISON, pricingFor, type ShownPlan } from "./pricing";
import { displayClass, Sticker } from "./ui";

const DARK_BUTTON =
  "bg-[#2a0081] text-white focus-visible:ring-[#2a0081]/40 dark:bg-white dark:text-[#2a0081]";

// Per-plan look: Vírgula is light, Ponto is white with a purple edge, Ponto
// Final is purple with yellow.
const LOOK: Record<
  ShownPlan["id"],
  { card: string; name: string; tag: string; button: string; check: string }
> = {
  virgula: {
    card: "bg-white text-[#16151c] dark:bg-[#1d1440] dark:text-white",
    name: "",
    tag: "bg-white text-[#2a0081] ring-1 ring-[#e7e7ec] dark:bg-[#2f2360] dark:text-white dark:ring-white/15",
    button: DARK_BUTTON,
    check: "bg-[#ece8f7] text-[#2a0081] dark:bg-white/15 dark:text-white",
  },
  ponto: {
    card: "bg-white text-[#16151c] ring-2 ring-[#2a0081] dark:bg-[#1d1440] dark:text-white dark:ring-[#c9b6ff]",
    name: "text-[#2a0081] dark:text-[#c9b6ff]",
    tag: "bg-[#2a0081] text-white dark:bg-[#c9b6ff] dark:text-[#120a2e]",
    button: DARK_BUTTON,
    check: "bg-[#ece8f7] text-[#2a0081] dark:bg-white/15 dark:text-white",
  },
  "ponto-final": {
    card: "bg-[#2a0081] text-white dark:bg-[#5b2ee0]",
    name: "text-[#f5c700]",
    tag: "bg-[#f5c700] text-[#2a0081]",
    button: "bg-[#f5c700] text-[#2a0081] focus-visible:ring-white/60",
    check: "bg-white/15 text-white",
  },
};

function Cell({ value }: { value: boolean | string }) {
  if (typeof value === "string") return <b>{value}</b>;
  return value ? (
    <span className="font-bold text-[#1f9d55] dark:text-[#5ee08f]">
      ✓<span className="sr-only">Incluído</span>
    </span>
  ) : (
    <span className="text-[#16151c]/30 dark:text-white/40">
      –<span className="sr-only">Não incluído</span>
    </span>
  );
}

// The plans and their prices (the same ones the signup charges).
export function PricingSection() {
  const { plans } = pricingFor(new Date());

  return (
    <section
      aria-labelledby="landing-pricing"
      className="relative bg-[#efe9ff] text-[#16151c] dark:bg-[#120a2e] dark:text-white"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <Sticker>Preços</Sticker>
        <h2
          id="landing-pricing"
          className={`${displayClass} mt-5 text-[clamp(3rem,6.6vw,5.75rem)]`}
        >
          Primeiro mês grátis.
        </h2>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#16151c]/75 dark:text-white/80">
          Em qualquer plano. A partir do segundo mês vale a mensalidade, e você
          cancela quando quiser.
        </p>
        <ul className="mt-12 grid gap-6 lg:grid-cols-3">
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
                      "relative flex h-full flex-col rounded-2xl p-7 shadow-[0_1px_3px_rgba(16,16,24,0.08)]",
                      look.card,
                    )}
                  >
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
                        "text-[2.75rem] leading-none",
                        look.name,
                      )}
                    >
                      {plan.name}
                    </h3>
                    <p className="mt-2 min-h-[3.25rem] text-base leading-relaxed opacity-80">
                      {plan.description}
                    </p>
                    <p className="mt-5 font-heading leading-[0.9] font-extrabold">
                      <span className="text-[clamp(2.75rem,12vw,3.75rem)] [font-stretch:80%]">
                        {plan.price}
                      </span>
                      <span className="ml-1 text-xl opacity-70">/mês</span>
                    </p>
                    <ul className="mt-5 mb-7 flex-1 space-y-2 text-base leading-snug">
                      {plan.includes.map((item) => (
                        <li key={item} className="flex gap-2.5">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-extrabold",
                              look.check,
                            )}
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

        {/* Native <details>: opens without JavaScript and with the keyboard. */}
        <details className="group mt-10">
          <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-full border-2 border-[#2a0081] px-6 font-heading font-bold text-[#2a0081] outline-none focus-visible:ring-4 focus-visible:ring-[#2a0081]/30 dark:border-[#c9b6ff] dark:text-[#c9b6ff] [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Conhecer as diferenças</span>
            <span className="hidden group-open:inline">Esconder a tabela</span>
            <span
              aria-hidden="true"
              className="transition-transform group-open:rotate-180"
            >
              ↓
            </span>
          </summary>
          <div className="mt-6 overflow-x-auto rounded-2xl border border-[#e7e7ec] bg-white dark:border-white/15 dark:bg-[#1d1440]">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <caption className="sr-only">O que cada plano tem</caption>
              <thead className="bg-[#f5f5f7] font-heading text-base dark:bg-[#2f2360]">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Recurso
                  </th>
                  {plans.map((plan) => (
                    <th
                      key={plan.id}
                      scope="col"
                      className="px-4 py-3 text-center text-[#2a0081] dark:text-white"
                    >
                      {plan.name}
                      <span className="block text-xs font-normal text-[#16151c]/60 dark:text-white/70">
                        {plan.price}/mês
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr
                    key={row.feature}
                    className="border-t border-[#e7e7ec] dark:border-white/15"
                  >
                    <th scope="row" className="px-4 py-3 font-medium">
                      {row.feature}
                    </th>
                    {row.cells.map((value, i) => (
                      <td key={plans[i]!.id} className="px-4 py-3 text-center">
                        <Cell value={value} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </section>
  );
}
