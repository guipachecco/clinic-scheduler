import { DateTime } from "luxon";
import {
  LAUNCH_ENDS_AT,
  planCents,
  type PlanId,
} from "@/app/landing/pricing";

export const FIRST_MONTH_CENTS = 500;
export const DRAFT_TTL_HOURS = 24;
export const LATE_BANNER_DAYS = 3;
export const READ_ONLY_DAYS = 7;

const ZONE = "America/Sao_Paulo";
const SLUG_MAX = 40; // keep in sync with the clinic form in clinics/fields.ts

const day = (date: string) => DateTime.fromISO(date, { zone: ZONE });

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
