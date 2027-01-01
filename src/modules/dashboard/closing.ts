import { formatCents } from "@/modules/services/fields";

import type { DayItem } from "./day";

// What an appointment of today still needs before the day can be closed.
// Client-safe.
export type ClosingStep =
  // Still to come or happening now: the day is not over.
  | "ahead"
  // A request nobody answered.
  | "answer"
  // Already over: she came or not?
  | "came"
  // She came and has not paid.
  | "pay"
  | "done";

export function closingStep(
  item: Pick<DayItem, "status" | "endsAt">,
  owes: boolean,
  now: Date,
): ClosingStep {
  if (item.status === "cancelled" || item.status === "no_show") return "done";
  if (item.status === "completed") return owes ? "pay" : "done";
  if (item.endsAt > now) return "ahead";
  return item.status === "requested" ? "answer" : "came";
}

// What the drawer should hold: cash in, minus what was paid in cash.
export const drawerCash = (
  entries: { methodName: string; amountCents: number }[],
): number =>
  entries
    .filter((entry) => /dinheiro/i.test(entry.methodName))
    .reduce((sum, entry) => sum + entry.amountCents, 0);

export type DayReport = {
  dayText: string;
  came: number;
  missed: number;
  // Null without the Financeiro module.
  received: {
    cents: number;
    methods: { name: string; cents: number }[];
  } | null;
  // Counted minus expected cash; null when nobody counted.
  drawerCents: number | null;
};

export function drawerText(differenceCents: number): string {
  if (differenceCents === 0) return "Bateu certinho";
  return differenceCents < 0
    ? `Faltam ${formatCents(-differenceCents)}`
    : `Sobram ${formatCents(differenceCents)}`;
}

// The day in a few lines, to send to a partner or keep. No client is named.
export function reportText(clinicName: string, report: DayReport): string {
  const { came, missed, received, drawerCents } = report;
  return [
    `*${clinicName}* · ${report.dayText}`,
    "",
    `Atendimentos: ${came}`,
    `Faltas: ${missed}`,
    ...(received
      ? [
          "",
          ...received.methods.map((m) => `${m.name}: ${formatCents(m.cents)}`),
          `*Entrou no dia: ${formatCents(received.cents)}*`,
        ]
      : []),
    ...(drawerCents === null ? [] : [`Gaveta: ${drawerText(drawerCents)}`]),
  ].join("\n");
}
