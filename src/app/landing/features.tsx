import { cn } from "@/lib/utils";

import { RiseIn } from "./motion";
import { displayClass, Float3D, Highlight, Sticker } from "./ui";

// Only what the system already does: no automatic reminders, no app-store
// app, no online payments.
const FEATURES = [
  {
    title: "Agendamento pelo link",
    text: "Sua clínica ganha um link só dela. A cliente escolhe o serviço e um horário livre, sem aquele vai e vem de mensagem.",
    icon: "link",
    span: "lg:col-span-2",
    card: "bg-[#2a0081] text-white",
    muted: "text-white/75",
  },
  {
    title: "Agenda e fichas",
    text: "Todos os horários num calendário só, e a ficha de cada cliente com contato e histórico de atendimentos.",
    icon: "calender",
    span: "",
    card: "bg-white text-[#1d1530]",
    muted: "text-[#1d1530]/70",
  },
  {
    title: "Financeiro",
    text: "Anote o que entrou e o que saiu e acompanhe o caixa da clínica, sem planilha e sem caderninho.",
    icon: "wallet",
    span: "",
    card: "bg-white text-[#1d1530]",
    muted: "text-[#1d1530]/70",
  },
  {
    title: "Página da clínica",
    text: "Uma página caprichada com seus serviços, as avaliações das clientes e o cartão fidelidade.",
    icon: "star",
    span: "lg:col-span-2",
    card: "bg-[#f5c700] text-[#2a0081]",
    muted: "text-[#2a0081]/80",
  },
];

// Step 5: what Zemana does, as rounded blocks with a 3D icon each.
export function Features() {
  return (
    <section
      aria-labelledby="landing-features"
      className="relative bg-[#f7f5f8] text-[#1d1530]"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <Sticker>O que a Zemana faz</Sticker>
        <h2
          id="landing-features"
          className={`${displayClass} mt-5 max-w-3xl text-[clamp(2.75rem,10vw,4.75rem)]`}
        >
          Tudo num <Highlight>lugar só</Highlight>.
        </h2>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <li key={feature.title} className={feature.span}>
              <RiseIn
                testId="feature-card"
                delay={index * 0.08}
                className="h-full"
              >
                <article
                  className={cn(
                    "group relative h-full overflow-hidden rounded-[1.75rem] p-7 shadow-[0_14px_44px_-26px_rgba(29,21,48,0.4)]",
                    feature.card,
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="absolute top-6 right-7 font-heading text-sm font-extrabold opacity-50"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <Float3D
                    name={feature.icon}
                    size={96}
                    delay={-index}
                    className="-mt-2 -ml-2 w-20"
                  />
                  <h3 className="mt-3 font-heading text-2xl leading-tight font-extrabold [font-stretch:80%] sm:text-[1.75rem]">
                    {feature.title}
                  </h3>
                  <p
                    className={cn(
                      "mt-2 max-w-md text-base leading-relaxed",
                      feature.muted,
                    )}
                  >
                    {feature.text}
                  </p>
                </article>
              </RiseIn>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
