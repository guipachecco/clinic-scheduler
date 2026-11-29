import { RiseIn } from "./motion";
import { displayClass, Float3D, Highlight, Sticker } from "./ui";

// Three steps, each with what the screen shows. Only what the system does
// today: the clinic confirms and sends the ready-made WhatsApp message itself.
const STEPS = [
  {
    title: "Monte sua agenda",
    text: "Cadastre seus serviços, preços e horários de atendimento. A gente ajuda pelo WhatsApp se precisar.",
    icon: "pencil",
    lines: [
      { label: "Limpeza de pele", value: "R$ 120" },
      { label: "Design de sobrancelha", value: "R$ 60", on: true },
      { label: "Massagem 60 min", value: "R$ 150" },
    ],
  },
  {
    title: "Divulgue seu link",
    text: "Coloque na bio do Instagram e no WhatsApp. A cliente escolhe o serviço e um horário livre, a qualquer hora.",
    icon: "link",
    lines: [
      { label: "zemana.com/sua-clinica", value: "↗", on: true },
      { label: "Ter 1 · 14:00", value: "livre" },
      { label: "Ter 1 · 15:30", value: "livre" },
    ],
  },
  {
    title: "Confirme e atenda",
    text: "O pedido cai na sua agenda. Você confirma com um toque e avisa as clientes pelo WhatsApp com a mensagem pronta.",
    icon: "whatsapp",
    lines: [
      { label: "Júlia · amanhã, 14:00", value: "Confirmar", on: true },
      { label: "Avisar clientes de amanhã", value: "3" },
    ],
  },
];

// Step 4: how it works, after the notebook story.
export function HowItWorks() {
  return (
    <section
      aria-labelledby="landing-steps"
      className="relative bg-[#eee9f5] text-[#1d1530]"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <Sticker>Como funciona</Sticker>
        <h2
          id="landing-steps"
          className={`${displayClass} mt-5 max-w-3xl text-[clamp(2.75rem,10vw,4.75rem)]`}
        >
          Três passos e sua agenda <Highlight>anda</Highlight>.
        </h2>
        <ol className="mt-12 grid gap-5 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <RiseIn delay={index * 0.08} className="h-full">
                <article className="h-full rounded-[1.75rem] bg-white p-7 shadow-[0_14px_44px_-26px_rgba(29,21,48,0.4)]">
                  <div className="flex items-start justify-between">
                    <span
                      aria-hidden="true"
                      className={`${displayClass} text-6xl text-[#2a0081]`}
                    >
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <Float3D
                      name={step.icon}
                      size={88}
                      delay={-index * 1.5}
                      className="-mt-3 -mr-2 w-20"
                    />
                  </div>
                  <h3 className="mt-3 font-heading text-2xl font-extrabold [font-stretch:80%]">
                    {step.title}
                  </h3>
                  <p className="mt-2 leading-relaxed text-[#1d1530]/70">
                    {step.text}
                  </p>
                  <ul
                    aria-hidden="true"
                    className="mt-5 grid gap-1.5 rounded-2xl bg-[#f7f5f8] p-3 text-[13px]"
                  >
                    {step.lines.map((line) => (
                      <li
                        key={line.label}
                        className={
                          line.on
                            ? "flex justify-between gap-3 rounded-xl bg-[#2a0081] px-3 py-2 font-bold text-white"
                            : "flex justify-between gap-3 rounded-xl bg-white px-3 py-2"
                        }
                      >
                        <span>{line.label}</span>
                        <b>{line.value}</b>
                      </li>
                    ))}
                  </ul>
                </article>
              </RiseIn>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
