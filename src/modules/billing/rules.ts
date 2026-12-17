import { DateTime } from "luxon";
import { LAUNCH_ENDS_AT, planCents, type PlanId } from "@/app/landing/pricing";

export const FIRST_MONTH_CENTS = 500;
export const DRAFT_TTL_HOURS = 24;
export const LATE_BANNER_DAYS = 3;
export const READ_ONLY_DAYS = 7;

const ZONE = "America/Sao_Paulo";
const SLUG_MAX = 40; // keep in sync with the clinic form in clinics/fields.ts

const day = (date: string) => DateTime.fromISO(date, { zone: ZONE });

// She paid ahead the period of the smaller plan already asked for: until it
// starts, another change would take from her, or give away, a paid month.
export const pendingChangePaid = (row: {
  planChangeOn: string | null;
  nextDueDate: string | null;
}): boolean =>
  row.planChangeOn !== null &&
  row.nextDueDate !== null &&
  row.nextDueDate > row.planChangeOn;

export function planPriceCents(plan: PlanId, dueDate: string): number {
  const { launchCents, regularCents } = planCents(plan);
  return day(dueDate).toMillis() < LAUNCH_ENDS_AT.getTime()
    ? launchCents
    : regularCents;
}

export function addOneMonth(date: string): string {
  return day(date).plus({ months: 1 }).toISODate()!;
}

export type BillingRow = {
  status: "active" | "overdue" | "cancelled";
  paidThrough: string | null;
  overdueSince: string | null;
  nextDueDate: string | null;
};

export type BillingStage = "ok" | "due" | "late" | "read_only";

export const READ_ONLY_ERROR =
  "Seu painel está só para leitura até a mensalidade ser paga.";

// Panel actions ("<file under (painel)>:<function>") that still run while the
// panel is read-only: what touches the end client, the subscription itself,
// and actions that only read. panel-actions-guard.test.ts checks every other
// action goes through requireWritable / isWritable.
export const READ_ONLY_ALLOWED: ReadonlySet<string> = new Set([
  // Approve or refuse a request, confirm (also after the Pix deposit),
  // cancel, mark attended or no-show.
  "agenda/actions.ts:changeStatusAction",
  "agenda/actions.ts:rescheduleAction",
  // Marks the WhatsApp reminder sent to the client.
  "agenda/avisos/actions.ts:markRemindedAction",
  // The client redeems her loyalty reward.
  "pagina/actions.ts:redeemLoyaltyAction",
  // A late owner must still be able to ask Zemana for help.
  "chamados/actions.ts:openTicketAction",
  "assinatura/actions.ts:cancelSubscriptionAction",
  "assinatura/actions.ts:reactivateSubscriptionAction",
  // Read only.
  "agenda/actions.ts:loadCalendarAction",
  "agenda/actions.ts:loadPackageCreditsAction",
  "pacientes/actions.ts:searchPatientsAction",
]);

export function billingStage(
  row: BillingRow | null,
  today: string,
): BillingStage {
  if (!row) return "ok";
  if (row.status === "cancelled") {
    return row.paidThrough !== null && today <= row.paidThrough
      ? "ok"
      : "read_only";
  }
  const since =
    row.status === "overdue"
      ? (row.overdueSince ?? row.nextDueDate)
      : row.nextDueDate;
  if (!since || today < since) return "ok";
  const daysLate = Math.round(day(today).diff(day(since), "days").days);
  if (daysLate >= READ_ONLY_DAYS) return "read_only";
  if (daysLate >= LATE_BANNER_DAYS) return "late";
  return "due";
}

export function slugFromName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
}

export function withSuffix(slug: string, n: number): string {
  const suffix = `-${n}`;
  return slug.slice(0, SLUG_MAX - suffix.length).replace(/-+$/, "") + suffix;
}
