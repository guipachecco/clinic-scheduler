// Display helpers for patient data. Pure, safe for server and client.

import { DateTime } from "luxon";

import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

// How long ago she came, in calendar days of the clinic: "hoje", "ontem",
// "há 9 dias", "há 3 meses", "há 2 anos".
export function visitAgo(date: Date, now: Date = new Date()): string {
  const day = (value: Date) =>
    DateTime.fromJSDate(value, { zone: CLINIC_TIME_ZONE }).startOf("day");
  const gap = (unit: "days" | "months" | "years") =>
    Math.floor(day(now).diff(day(date), unit).as(unit));
  const days = gap("days");
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  if (days < 60) return `há ${days} dias`;
  const years = gap("years");
  if (years < 1) return `há ${gap("months")} meses`;
  return years === 1 ? "há 1 ano" : `há ${years} anos`;
}

// 1990-05-10 -> 10/05/1990
export function formatDate(isoDate: string | null): string {
  if (!isoDate) return "";
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}
