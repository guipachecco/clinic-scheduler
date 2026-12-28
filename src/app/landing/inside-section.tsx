import { InsideTabs, type InsideTab } from "./inside-tabs";
import { RiseIn } from "./motion";
import { displayClass } from "./ui";

const TABS: InsideTab[] = [
  {
    id: "agenda",
    label: "Agenda",
    caption: "Quem vem, a que horas e o que falta confirmar",
    desktop: {
      name: "agenda-desktop",
      alt: "Agenda da semana no computador, com os horários marcados e dois pedidos para confirmar",
    },
    phone: {
      name: "inicio-celular",
      alt: "Tela inicial no celular, com a próxima cliente e os horários do dia",
    },
  },
  {
    id: "financeiro",
    label: "Financeiro",
    caption: "Quanto entrou, quanto saiu e quanto sobrou",
    desktop: {
      name: "financeiro-desktop",
      alt: "Resumo do mês no computador, com o que sobrou e de onde veio o dinheiro",
    },
    phone: {
      name: "financeiro-celular",
      alt: "Resumo do mês no celular, com o que entrou, saiu e sobrou",
    },
  },
  {
    id: "pagina",
    label: "Sua página",
    caption: "Com a sua cor, a sua marca e os seus preços",
    desktop: {
      name: "pagina-desktop",
      alt: "Página do negócio no computador, com a capa, a marca e o botão de marcar",
    },
    phone: {
      name: "pagina-celular",
      alt: "Página do negócio no celular, com os serviços e os preços",
    },
  },
  {
    id: "marcar",
    label: "A cliente marcando",
    caption: "Ela só vê o que está livre",
    phone: {
      name: "marcar-celular",
      alt: "Tela em que a cliente escolhe o dia e um dos horários livres",
    },
  },
];

// Real screenshots of the system, in tabs, just before the prices.
export function InsideSection() {
  return (
    <section
      aria-labelledby="landing-inside"
      className="overflow-hidden bg-[#120a2e] text-white dark:bg-[#1d1440]"
    >
      <div className="mx-auto w-full max-w-6xl px-4 pt-16 pb-24 sm:px-6 lg:pt-24 lg:pb-32">
        <h2
          id="landing-inside"
          className={`${displayClass} text-[clamp(3rem,6.6vw,5.75rem)]`}
        >
          O dia inteiro numa tela.
        </h2>
        <p className="mt-4 text-lg">
          Telas reais do sistema, com um negócio de exemplo.
        </p>
        <RiseIn>
          <InsideTabs tabs={TABS} />
        </RiseIn>
      </div>
    </section>
  );
}
