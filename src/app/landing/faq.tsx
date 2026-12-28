import { displayClass, Sticker } from "./ui";

// What people ask before a quote, answered in full. Native <details>: works
// without JavaScript and with the keyboard.
const QUESTIONS = [
  {
    q: "Quanto custa e como funciona o primeiro mês?",
    a: "O primeiro mês é grátis, em qualquer plano. A partir do segundo, você paga a mensalidade do plano que escolheu: o Vírgula sai por R$ 44,90, o Ponto por R$ 69,90 e o Ponto Final por R$ 149,90, por Pix, que é o jeito padrão. Dá pra cancelar quando quiser.",
  },
  {
    q: "Eu uso caderno ou planilha hoje. É difícil começar?",
    a: "Não. A gente monta com você pelo WhatsApp, sem custo: seus serviços, preços e horários de atendimento. Depois é só colocar o link na bio do Instagram e no WhatsApp.",
  },
  {
    q: "Como a minha cliente marca o horário?",
    a: "Você ganha um link só seu (dá pra colocar na bio do Instagram e no WhatsApp). A cliente abre, escolhe o serviço e vê só os horários que estão livres de verdade, então não tem como marcar duas pessoas no mesmo horário. O pedido cai na sua agenda na hora, e você confirma com um toque.",
  },
  {
    q: "A Zemana manda mensagem no WhatsApp pra minha cliente?",
    a: "Sim. Um dia antes do horário, a cliente recebe um lembrete no WhatsApp com o dia, a hora e o serviço, e pode confirmar por ali. Assim fica bem mais difícil esquecer. A mensagem sai pelo número da Zemana, e você pode desligar os lembretes quando quiser.",
  },
  {
    q: "Dá pra cobrar um sinal pra garantir o horário?",
    a: "Dá, nos planos Ponto e Ponto Final. Você pode pedir um sinal por Pix na hora em que a cliente marca. O valor fica registrado no seu caixa junto com o atendimento, e se precisar desmarcar, dá pra registrar a devolução do sinal. Assim quem marca e some deixa de ser prejuízo seu.",
  },
  {
    q: "Posso usar com mais de um profissional?",
    a: "Pode, nos planos Ponto e Ponto Final. Você cadastra cada profissional da equipe com os serviços que ele faz e os horários em que atende. A cliente escolhe com quem quer marcar, e cada um vê a própria agenda sem bagunçar a do outro.",
  },
  {
    q: "Como funcionam as mensagens de WhatsApp de cada plano?",
    a: "Cada lembrete ou aviso que a Zemana manda pra sua cliente no WhatsApp conta como uma mensagem. Todo mês o seu plano já vem com mensagens incluídas: 50 no Vírgula, 150 no Ponto e 300 no Ponto Final. Pra ter uma ideia, quem atende uns 7 horários por dia manda perto de 150 lembretes no mês. Se passar do que o plano inclui, cada mensagem a mais custa R$ 0,17 e entra na mensalidade seguinte. As mensagens que não forem usadas não acumulam pro mês seguinte.",
  },
  {
    q: "Preciso instalar alguma coisa ou ter computador?",
    a: "Não. A Zemana funciona no navegador, tanto no celular quanto no computador. Você entra com seu e-mail e senha e pronto. Se quiser, dá pra adicionar um atalho na tela inicial do celular e abrir como se fosse um aplicativo.",
  },
  {
    q: "Serve pra minha área?",
    a: "Serve pra qualquer negócio que atende com horário marcado: salão, barbearia, estética, consultório, fisioterapia, odontologia, estúdio, aulas particulares e muito mais. Se você tem clientes, serviços e horários, a Zemana organiza. Na dúvida, chama a gente no WhatsApp e conta como você trabalha.",
  },
  {
    q: "Tem fidelidade ou multa pra cancelar?",
    a: "Não. Você paga mês a mês e cancela quando quiser, sem multa e sem precisar dar explicação. Seus dados continuam sendo seus.",
  },
];

// Questions and answers, before the last call.
export function Faq() {
  return (
    <section
      aria-labelledby="landing-faq"
      className="relative bg-white text-[#16151c] dark:bg-[#120a2e] dark:text-white"
    >
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:py-28">
        <div>
          <Sticker>Dúvidas</Sticker>
          <h2
            id="landing-faq"
            className={`${displayClass} mt-5 text-[clamp(3rem,6vw,5rem)]`}
          >
            Antes de chamar.
          </h2>
          <p className="mt-4 max-w-sm text-lg text-[#16151c]/70 dark:text-white/75">
            Não achou o que procurava? Chama a gente no WhatsApp.
          </p>
        </div>
        <div>
          {QUESTIONS.map((item, index) => (
            <details
              key={item.q}
              open={index === 0}
              className="group border-b border-[#16151c]/10 py-5 dark:border-white/15"
            >
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-md font-heading text-lg font-bold outline-none focus-visible:ring-4 focus-visible:ring-[#2a0081]/30 [&::-webkit-details-marker]:hidden">
                {item.q}
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-[#2a0081] text-lg text-white transition-transform group-open:rotate-45 dark:bg-[#f5c700] dark:text-[#2a0081]"
                >
                  +
                </span>
              </summary>
              <p className="mt-2 max-w-xl leading-relaxed text-[#16151c]/75 dark:text-white/80">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
