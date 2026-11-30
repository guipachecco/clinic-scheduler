// Root's reading of the numbers the system already has: what needs attention
// now (alerts), how far each clinic set itself up (setup score), what each
// one pays against what her WhatsApp costs (margin) and where new clinics
// stop (funnel). Pure functions, so they are tested without a database.

import { formatCents } from "@/modules/services/fields";

export const MESSAGE_COST_CENTS = 17; // one sent WhatsApp message (Meta contract)
export const IDLE_DAYS = 14;
const DAY_MS = 86_400_000;

export type SetupInput = {
  whatsappPhone: string | null;
  logoMediaId: string | null;
  coverMediaId: string | null;
  headline: string | null;
  about: string | null;
  onlineBookingEnabled: boolean;
};

export type UsageInput = {
  services: number;
  professionals: number;
  appointments: number;
  mercadoPago: boolean;
  asaas: boolean;
};

export type SetupStep = { label: string; ok: boolean };

export function setupSteps(
  clinic: SetupInput,
  usage: UsageInput | undefined,
): SetupStep[] {
  return [
    { label: "WhatsApp de contato", ok: Boolean(clinic.whatsappPhone) },
    {
      label: "Logo ou capa",
      ok: Boolean(clinic.logoMediaId || clinic.coverMediaId),
    },
    {
      label: "Texto da página",
      ok: Boolean(clinic.headline?.trim() || clinic.about?.trim()),
    },
    // Not counting the "Avaliação / encaixe" every clinic starts with.
    { label: "Serviços cadastrados", ok: (usage?.services ?? 0) > 0 },
    { label: "Equipe cadastrada", ok: (usage?.professionals ?? 0) > 0 },
    { label: "Agendamento online", ok: clinic.onlineBookingEnabled },
    {
      label: "Recebe Pix",
      ok: Boolean(usage?.mercadoPago || usage?.asaas),
    },
    { label: "Primeiro agendamento", ok: (usage?.appointments ?? 0) > 0 },
  ];
}

// 0 to 100, every step weighing the same.
export function setupScore(steps: SetupStep[]): number {
  if (steps.length === 0) return 0;
  return Math.round((steps.filter((s) => s.ok).length / steps.length) * 100);
}

export type AlertTone = "danger" | "warning" | "info";
export type Alert = {
  tone: AlertTone;
  title: string;
  detail: string;
  href: string;
};

export type AlertInput = {
  now: Date;
  // "YYYY-MM-DD", Brasília.
  today: string;
  clinics: {
    id: string;
    name: string;
    isActive: boolean;
    createdAt: Date;
    lastActivityAt: Date | null;
  }[];
  // Money in still unpaid (zemana_ledger, direction "in").
  openIncome: { description: string; amountCents: number; dueOn: string }[];
  whatsapp: { sent: number; failed: number };
  errors24h: number;
  unresolvedTickets: number;
};

const TONE_ORDER: Record<AlertTone, number> = {
  danger: 0,
  warning: 1,
  info: 2,
};

export function buildAlerts(input: AlertInput): Alert[] {
  const alerts: Alert[] = [];

  const overdue = input.openIncome.filter((e) => e.dueOn < input.today);
  if (overdue.length > 0) {
    const total = overdue.reduce((sum, e) => sum + e.amountCents, 0);
    alerts.push({
      tone: "danger",
      title:
        overdue.length === 1
          ? "1 mensalidade atrasada"
          : `${overdue.length} mensalidades atrasadas`,
      detail: `${formatCents(total)} vencidos: ${overdue
        .slice(0, 3)
        .map((e) => e.description)
        .join(", ")}${overdue.length > 3 ? "…" : ""}`,
      href: "/admin/zemana",
    });
  }

  const tried = input.whatsapp.sent + input.whatsapp.failed;
  if (input.whatsapp.failed >= 5 && input.whatsapp.failed / tried >= 0.1) {
    alerts.push({
      tone: "danger",
      title: "WhatsApp falhando",
      detail: `${input.whatsapp.failed} de ${tried} mensagens não saíram este mês.`,
      href: "/admin/mensagens",
    });
  }

  for (const clinic of input.clinics) {
    if (!clinic.isActive) continue;
    const since = clinic.lastActivityAt ?? clinic.createdAt;
    const days = Math.floor((input.now.getTime() - since.getTime()) / DAY_MS);
    if (days < IDLE_DAYS) continue;
    alerts.push({
      tone: "warning",
      title: `${clinic.name} parada`,
      detail: clinic.lastActivityAt
        ? `Ninguém mexe no painel há ${days} dias. Vale chamar.`
        : `Cadastrada há ${days} dias e ainda não usou o painel.`,
      href: `/admin/clinicas/${clinic.id}`,
    });
  }

  if (input.errors24h > 0) {
    alerts.push({
      tone: "warning",
      title:
        input.errors24h === 1
          ? "1 erro no sistema nas últimas 24 h"
          : `${input.errors24h} erros no sistema nas últimas 24 h`,
      detail: "Veja o que aconteceu no Monitoramento.",
      href: "/admin/monitoramento",
    });
  }

  if (input.unresolvedTickets > 0) {
    alerts.push({
      tone: "info",
      title:
        input.unresolvedTickets === 1
          ? "1 chamado esperando você"
          : `${input.unresolvedTickets} chamados esperando você`,
      detail: "Pedidos de correção das clínicas.",
      href: "/admin/suporte",
    });
  }

  return alerts.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
}

export type MarginRow = {
  clinicId: string;
  name: string;
  receivedCents: number;
  messages: number;
  costCents: number;
  marginCents: number;
};

// What each clinic paid Zemana against what her WhatsApp cost, same period.
export function clinicMargins(
  clinics: { id: string; name: string }[],
  received: Map<string, number>,
  messagesSent: Map<string, number>,
): MarginRow[] {
  return clinics
    .map((c) => {
      const receivedCents = received.get(c.id) ?? 0;
      const messages = messagesSent.get(c.id) ?? 0;
      const costCents = messages * MESSAGE_COST_CENTS;
      return {
        clinicId: c.id,
        name: c.name,
        receivedCents,
        messages,
        costCents,
        marginCents: receivedCents - costCents,
      };
    })
    .sort((a, b) => a.marginCents - b.marginCents);
}

export type FunnelStep = { label: string; count: number };

export function clinicFunnel(
  clinics: (SetupInput & { id: string })[],
  usage: Map<string, UsageInput>,
  everPaid: Set<string>,
): FunnelStep[] {
  const services = clinics.filter((c) => (usage.get(c.id)?.services ?? 0) > 0);
  const page = services.filter(
    (c) =>
      Boolean(c.headline?.trim() || c.about?.trim()) &&
      Boolean(c.logoMediaId || c.coverMediaId),
  );
  const booked = page.filter((c) => (usage.get(c.id)?.appointments ?? 0) > 0);
  const paid = booked.filter((c) => everPaid.has(c.id));
  return [
    { label: "Cadastradas", count: clinics.length },
    { label: "Com serviços", count: services.length },
    { label: "Página montada", count: page.length },
    { label: "Primeiro agendamento", count: booked.length },
    { label: "Pagaram mensalidade", count: paid.length },
  ];
}
