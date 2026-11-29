import { displayClass, Sticker } from "./ui";

// Short answers to what people ask before a quote. Native <details>: works
// without JavaScript and with the keyboard.
const QUESTIONS = [
  {
    q: "Preciso instalar alguma coisa?",
    a: "Não. A Zemana funciona no navegador do celular ou do computador.",
  },
  {
    q: "Tem fidelidade ou multa pra cancelar?",
    a: "Não. Você paga mês a mês e cancela quando quiser.",
  },
  {
    q: "Como a cliente marca o horário?",
    a: "Pelo seu link. Ela escolhe o serviço, vê só os horários livres e pede o horário, que já aparece na sua agenda.",
  },
  {
    q: "Serve pra minha área?",
    a: "Serve pra quem atende por horário: salão, estética, barbearia, odontologia, fisioterapia, massoterapia e outras áreas de beleza e saúde.",
  },
  {
    q: "Qual a diferença entre o Agenda e o Completo?",
    a: "O Completo traz tudo do Agenda e mais orçamento, pacotes de sessões, parcelas, caixa com valores a receber, anamnese e produtos.",
  },
];

// Step 7: questions and answers, before the last call.
export function Faq() {
  return (
    <section
      aria-labelledby="landing-faq"
      className="relative bg-[#f7f5f8] text-[#1d1530]"
    >
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:py-28">
        <div>
          <Sticker>Dúvidas</Sticker>
          <h2
            id="landing-faq"
            className={`${displayClass} mt-5 text-[clamp(2.5rem,8vw,3.75rem)]`}
          >
            Perguntas frequentes.
          </h2>
          <p className="mt-4 max-w-sm text-lg text-[#1d1530]/70">
            Não achou o que procurava? Chama a gente no WhatsApp.
          </p>
        </div>
        <div>
          {QUESTIONS.map((item, index) => (
            <details
              key={item.q}
              open={index === 0}
              className="group border-b border-[#1d1530]/10 py-5"
            >
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-md font-heading text-lg font-bold outline-none focus-visible:ring-4 focus-visible:ring-[#2a0081]/30 [&::-webkit-details-marker]:hidden">
                {item.q}
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-[#2a0081] text-lg text-white transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-2 max-w-xl leading-relaxed text-[#1d1530]/75">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
