import { whatsappUrl } from "./quote-link";

export type PlanId = "virgula" | "ponto" | "ponto-final";

// The launch price window (billing rules) ends at 01/01/2027 00:00 in São Paulo (UTC-3).
export const LAUNCH_ENDS_AT = new Date("2027-01-01T03:00:00Z");

// WhatsApp messages beyond the plan's monthly allowance, in cents.
export const EXTRA_MESSAGE_CENTS = 17;

export type ShownPlan = {
  id: PlanId;
  name: string;
  audience: string;
  description: string;
  includes: string[];
  messages: number;
  price: string;
  regularPrice: string | null;
  ctaLabel: string;
  ctaHref: string;
};

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

// Plain space instead of the no-break space Intl emits, so text compares simply.
export function formatBRL(cents: number): string {
  return brl.format(cents / 100).replace(/ /g, " ");
}

// The ?plano= value of a link to /comecar, or undefined when it is not a plan.
export function planFromParam(
  value: string | string[] | undefined,
): PlanId | undefined {
  return PLANS.find((p) => p.id === value)?.id;
}

// Prices in cents.
const PLANS: {
  id: PlanId;
  name: string;
  audience: string;
  description: string;
  includes: string[];
  messages: number;
  launchCents: number;
  regularCents: number;
}[] = [
  {
    id: "virgula",
    name: "Vírgula",
    audience: "Atende sem equipe",
    description:
      "Pra quem quer as clientes marcando sozinhas e a semana organizada.",
    includes: [
      "Agenda e fichas das clientes",
      "Seu link de agendamento",
      "Página com avaliações e fidelidade",
      "50 mensagens de WhatsApp por mês",
    ],
    messages: 50,
    launchCents: 2990,
    regularCents: 4490,
  },
  {
    id: "ponto",
    name: "Ponto",
    audience: "Tem movimento e equipe",
    description:
      "Pra quem já tem agenda cheia, divide o espaço e não quer mais levar furo.",
    includes: [
      "Tudo do Vírgula",
      "Sinal por Pix pra garantir o horário",
      "Caixa: o que entrou e o que saiu",
      "Vários profissionais na mesma agenda",
      "150 mensagens de WhatsApp por mês",
    ],
    messages: 150,
    launchCents: 5990,
    regularCents: 6990,
  },
  {
    id: "ponto-final",
    name: "Ponto Final",
    audience: "Vende pacote ou parcela",
    description:
      "Pra quem também faz orçamento, vende pacote de sessões ou parcela.",
    includes: [
      "Tudo do Ponto",
      "Orçamento, pacotes e parcelas",
      "Valores a receber",
      "Controle de produtos",
      "300 mensagens de WhatsApp por mês",
    ],
    messages: 300,
    launchCents: 9900,
    regularCents: 14990,
  },
];

// The "Conhecer as diferenças" table: one row per feature, one cell per plan
// in PLANS order. true = included, false = not, string = the amount.
export function planCents(plan: PlanId): {
  launchCents: number;
  regularCents: number;
} {
  const { launchCents, regularCents } = PLANS.find((p) => p.id === plan)!;
  return { launchCents, regularCents };
}

export const COMPARISON: { feature: string; cells: (boolean | string)[] }[] = [
  { feature: "Agenda e fichas das clientes", cells: [true, true, true] },
  { feature: "Link de agendamento", cells: [true, true, true] },
  { feature: "Página com avaliações e fidelidade", cells: [true, true, true] },
  { feature: "Lembrete no WhatsApp 1 dia antes", cells: [true, true, true] },
  {
    feature: "Mensagens de WhatsApp por mês",
    cells: PLANS.map((p) => String(p.messages)),
  },
  {
    feature: "Mensagem a mais",
    cells: PLANS.map(() => formatBRL(EXTRA_MESSAGE_CENTS)),
  },
  { feature: "Sinal por Pix", cells: [false, true, true] },
  { feature: "Caixa", cells: [false, true, true] },
  { feature: "Vários profissionais", cells: [false, true, true] },
  { feature: "Orçamento, pacotes e parcelas", cells: [false, false, true] },
  { feature: "Valores a receber", cells: [false, false, true] },
  { feature: "Controle de produtos", cells: [false, false, true] },
];

export function pricingFor(now: Date): { launch: boolean; plans: ShownPlan[] } {
  const launch = now < LAUNCH_ENDS_AT;
  return {
    launch,
    plans: PLANS.map((p) => ({
      id: p.id,
      name: p.name,
      audience: p.audience,
      description: p.description,
      includes: p.includes,
      messages: p.messages,
      price: formatBRL(p.regularCents),
      regularPrice: null,
      ctaLabel: `Quero o ${p.name}`,
      ctaHref: whatsappUrl(
        `Oi! Vi o site da Zemana e quero o plano ${p.name}.`,
      ),
    })),
  };
}
