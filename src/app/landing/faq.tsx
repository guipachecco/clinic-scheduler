import { displayClass, Sticker } from "./ui";

// What people ask before a quote, answered in full. Native <details>: works
// without JavaScript and with the keyboard.
const QUESTIONS = [
  {
    q: "O que é a Zemana, na prática?",
    a: "É o lugar onde fica tudo do seu atendimento: a agenda da semana, a ficha de cada cliente, o link pra ela marcar sozinha, os lembretes no WhatsApp e o caixa. No lugar de caderno, planilha e mensagem perdida no celular, você abre a Zemana e vê quem vem hoje, o que já foi pago e o que falta receber.",
  },
  {
    q: "Preciso instalar alguma coisa ou ter computador?",
    a: "Não. A Zemana funciona no navegador, tanto no celular quanto no computador. Você entra com seu e-mail e senha e pronto. Se quiser, dá pra adicionar um atalho na tela inicial do celular e abrir como se fosse um aplicativo.",
  },
  {
    q: "Como a minha cliente marca o horário?",
    a: "Você ganha um link só seu (dá pra colocar na bio do Instagram e no WhatsApp). A cliente abre, escolhe o serviço e vê só os horários que estão livres de verdade, então não tem como marcar duas pessoas no mesmo horário. O pedido cai na sua agenda na hora, e você confirma com um toque.",
  },
  {
    q: "A Zemana manda mensagem no WhatsApp pra minha cliente?",
    a: "Sim. Um dia antes do horário, a cliente recebe um lembrete no WhatsApp com o dia, a hora e o serviço, e pode confirmar por ali. Isso diminui muito o número de pessoas que esquecem e não aparecem. A mensagem sai pelo número da Zemana, e você pode desligar os lembretes quando quiser.",
  },
  {
    q: "Dá pra cobrar um sinal pra garantir o horário?",
    a: "Dá, nos planos Ponto e Ponto Final. Você pode pedir um sinal por Pix na hora em que a cliente marca. O valor fica registrado no seu caixa junto com o atendimento, e se precisar desmarcar, dá pra registrar a devolução do sinal. Assim quem marca e some deixa de ser prejuízo seu.",
  },
  {
    q: "Serve pra minha área?",
    a: "Serve pra qualquer negócio que atende com horário marcado: salão, barbearia, estética, consultório, fisioterapia, odontologia, estúdio, aulas particulares e muito mais. Se você tem clientes, serviços e horários, a Zemana organiza. Na dúvida, chama a gente no WhatsApp e conta como você trabalha.",
  },
  {
    q: "Posso usar com mais de um profissional?",
    a: "Pode, nos planos Ponto e Ponto Final. Você cadastra cada profissional da equipe com os serviços que ele faz e os horários em que atende. A cliente escolhe com quem quer marcar, e cada um vê a própria agenda sem bagunçar a do outro.",
  },
  {
    q: "Qual a diferença entre o Vírgula, o Ponto e o Ponto Final?",
    a: "O Vírgula é pra quem atende sozinho e quer a agenda organizada: agenda, fichas das clientes, link de agendamento, página com avaliações e cartão fidelidade e 50 mensagens de WhatsApp por mês. O Ponto é pra quem já tem movimento: traz tudo do Vírgula e mais sinal por Pix pra garantir o horário, caixa com o que entrou e o que saiu, vários profissionais na mesma agenda e 150 mensagens por mês. O Ponto Final é pra quem vende tratamento: traz tudo do Ponto e mais orçamento, pacotes de sessões, parcelas, valores a receber, anamnese, controle de produtos e 300 mensagens por mês. Na seção de preços, o botão “Conhecer as diferenças” mostra tudo lado a lado.",
  },
  {
    q: "Quanto custa e como funciona o primeiro mês grátis?",
    a: "No preço de lançamento, o Vírgula sai por R$ 29,90 por mês, o Ponto por R$ 59,90 e o Ponto Final por R$ 99,00. Quem entrar agora garante o preço de lançamento por 12 meses. O primeiro mês é grátis: você usa tudo de verdade e só começa a pagar depois, se gostar.",
  },
  {
    q: "Como funcionam as mensagens de WhatsApp de cada plano?",
    a: "Cada lembrete ou aviso que a Zemana manda pra sua cliente no WhatsApp conta como uma mensagem. Todo mês o seu plano já vem com mensagens incluídas: 50 no Vírgula, 150 no Ponto e 300 no Ponto Final. Pra ter uma ideia, quem atende uns 7 horários por dia manda perto de 150 lembretes no mês. Se passar do que o plano inclui, cada mensagem a mais custa R$ 0,17 e entra na mensalidade seguinte. As mensagens que não forem usadas não acumulam pro mês seguinte.",
  },
  {
    q: "Tem fidelidade ou multa pra cancelar?",
    a: "Não. Você paga mês a mês e cancela quando quiser, sem multa e sem precisar dar explicação. Seus dados continuam sendo seus.",
  },
  {
    q: "Eu uso caderno ou planilha hoje. É difícil começar?",
    a: "Não. Você cadastra seus serviços, preços e horários de atendimento uma vez, e a agenda já fica pronta pra receber marcações. Se preferir, a gente te ajuda a montar tudo pelo WhatsApp, sem custo.",
  },
  {
    q: "E se eu precisar de ajuda?",
    a: "Você fala com gente de verdade pelo WhatsApp. É só chamar que a gente responde e resolve junto com você, seja uma dúvida de como usar ou alguma coisa que não funcionou.",
  },
];

// Step 7: questions and answers, before the last call.
export function Faq() {
  return (
    <section
      aria-labelledby="landing-faq"
      className="relative bg-[#f5f5f7] text-[#16151c]"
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
          <p className="mt-4 max-w-sm text-lg text-[#16151c]/70">
            Não achou o que procurava? Chama a gente no WhatsApp.
          </p>
        </div>
        <div>
          {QUESTIONS.map((item, index) => (
            <details
              key={item.q}
              open={index === 0}
              className="group border-b border-[#16151c]/10 py-5"
            >
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-md font-heading text-lg font-bold outline-none focus-visible:ring-4 focus-visible:ring-[#2a0081]/30 [&::-webkit-details-marker]:hidden">
                {item.q}
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-[#2a0081] text-lg text-white transition-transform group-open:rotate-0"
                >
                  +
                </span>
              </summary>
              <p className="mt-2 max-w-xl leading-relaxed text-[#16151c]/75">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
