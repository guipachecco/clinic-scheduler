import { DateTime } from "luxon";

import type { RequestedItem } from "@/modules/appointments/appointments";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

import type { RequestedListItem } from "./requested-list";

function local(iso: string) {
  return DateTime.fromISO(iso, { zone: CLINIC_TIME_ZONE }).setLocale("pt-BR");
}

// "terça-feira" -> "terça"; "sábado" stays.
function weekdayName(date: DateTime) {
  return date.toFormat("cccc").replace("-feira", "");
}

// "hoje, 14:00", "amanhã, 09:30", "sexta, 10:00" within the next days, or
// "sexta, 13/11, 10:00" further on.
function whenLabel(iso: string, now: DateTime) {
  const start = local(iso);
  const time = start.toFormat("HH:mm");
  // Rounded: a DST day is 23 or 25 hours long.
  const days = Math.round(
    start.startOf("day").diff(now.startOf("day"), "days").days,
  );
  if (days < 1) return `hoje, ${time}`;
  if (days < 2) return `amanhã, ${time}`;
  if (days < 7) return `${weekdayName(start)}, ${time}`;
  return `${weekdayName(start)}, ${start.toFormat("dd/MM")}, ${time}`;
}

// The requested rows with their "quando" detail.
export function toRequestedListItems(
  requested: RequestedItem[],
  now: Date,
): RequestedListItem[] {
  const localNow = DateTime.fromJSDate(now, {
    zone: CLINIC_TIME_ZONE,
  }).setLocale("pt-BR");
  return requested.map((event) => ({
    id: event.id,
    patientLabel: event.patientLabel,
    detail: `${event.serviceLabel} · ${whenLabel(event.start, localNow)}`,
    requiresApproval: event.requiresApproval,
  }));
}
