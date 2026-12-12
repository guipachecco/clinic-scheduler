import type { Route } from "next";

// Pure rules of the "Resumo do mês" (design 2026-12-11), kept apart so they
// are tested without a database.

// Whole percentages that add up to 100 (largest remainder; a tie goes to the
// larger value, then to the first).
export function roundPercents(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((v) => (v / total) * 100);
  const result = exact.map(Math.floor);
  let left = 100 - result.reduce((a, b) => a + b, 0);
  // Rounded so float noise (66.666… vs 6.666…) does not break a tie.
  const rest = (v: number) => Math.round((v - Math.floor(v)) * 1e6);
  const order = exact
    .map((v, i) => ({ i, rest: rest(v), value: values[i]! }))
    .sort((a, b) => b.rest - a.rest || b.value - a.value || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    result[i]! += 1;
    left -= 1;
  }
  return result;
}

// One installment payment (or its reversal, negative) split over the sale's
// items by their value. Leftover cents go to the largest item; items worth
// nothing put the whole amount on the first.
export function splitPayment(
  cents: number,
  items: { label: string; cents: number }[],
): { label: string; cents: number }[] {
  if (items.length === 0) return [];
  const total = items.reduce((a, b) => a + b.cents, 0);
  if (total <= 0) {
    return items.map((item, i) => ({
      label: item.label,
      cents: i === 0 ? cents : 0,
    }));
  }
  const sign = cents < 0 ? -1 : 1;
  const amount = Math.abs(cents);
  const parts = items.map((item) => Math.floor((amount * item.cents) / total));
  const largest = items.reduce(
    (best, item, i) => (item.cents > items[best]!.cents ? i : best),
    0,
  );
  parts[largest]! += amount - parts.reduce((a, b) => a + b, 0);
  return items.map((item, i) => ({
    label: item.label,
    cents: sign * parts[i]! || 0,
  }));
}

export const REVERSALS_LABEL = "Estornos de outros meses";

// The "De onde entrou" lines: positive ones, largest first, with their share;
// lines a reversal left negative go together in one line with no share, so
// the lines always add up to money in.
export function incomeLinesFrom(
  lines: { label: string; cents: number }[],
): { label: string; cents: number; pct: number | null }[] {
  const positive = lines
    .filter((line) => line.cents > 0)
    .sort((a, b) => b.cents - a.cents || a.label.localeCompare(b.label));
  const pcts = roundPercents(positive.map((line) => line.cents));
  const negative = lines
    .filter((line) => line.cents < 0)
    .reduce((s, line) => s + line.cents, 0);
  return [
    ...positive.map((line, i) => ({ ...line, pct: pcts[i]! as number | null })),
    ...(negative < 0
      ? [{ label: REVERSALS_LABEL, cents: negative, pct: null }]
      : []),
  ];
}

// "yyyy-mm" of the month before the day `today` ("yyyy-mm-dd").
export function previousMonth(today: string): string {
  const [y, m] = today.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

// Change of money in against last month, whole percent; null when last month
// had nothing to compare with.
export function changePct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export type TipInput = {
  noShowRate: number | null;
  returnRate: number | null;
  averages: { no_show_rate?: number; return_rate?: number };
  depositOn: boolean;
  anyServiceWithReturn: boolean;
  remindersOn: boolean;
};

export type Tip = {
  kind: "deposit" | "returns" | "reminders";
  text: string;
  action: string;
  href: Route;
};

// The month's tip: the first rule that matches, in the design's order.
export function pickTip(input: TipInput): Tip | null {
  const { averages } = input;
  if (
    input.noShowRate !== null &&
    averages.no_show_rate !== undefined &&
    input.noShowRate > averages.no_show_rate &&
    !input.depositOn
  ) {
    return {
      kind: "deposit",
      text: "Mais clientes suas faltaram do que a média. Com o sinal por Pix, quem marca garante o horário.",
      action: "Ligar o sinal por Pix",
      href: "/admin/financeiro/sinal-pix",
    };
  }
  if (
    input.returnRate !== null &&
    averages.return_rate !== undefined &&
    input.returnRate < averages.return_rate &&
    !input.anyServiceWithReturn
  ) {
    return {
      kind: "returns",
      text: "Menos clientes suas voltaram do que a média. Diga em cada serviço quando a cliente deve voltar, e a Zemana lembra você de chamá-la.",
      action: "Configurar o retorno nos serviços",
      href: "/admin/servicos",
    };
  }
  if (!input.remindersOn) {
    return {
      kind: "reminders",
      text: "O lembrete do WhatsApp está desligado. Com ele, a cliente recebe o aviso antes do horário.",
      action: "Ligar o lembrete",
      href: "/admin/agenda/avisos",
    };
  }
  return null;
}
