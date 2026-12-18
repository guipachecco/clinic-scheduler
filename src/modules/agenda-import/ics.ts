import ICAL from "ical.js";
import { DateTime, IANAZone } from "luxon";

export const MAX_EVENTS = 500;
export const HORIZON_DAYS = 90;
// Occurrences walked per repeating event: a daily event started ~55 years ago
// still reaches today; anything denser just stops early.
const MAX_ITERATIONS = 20_000;

export type CalendarEvent = {
  uid: string;
  startsAt: Date;
  endsAt: Date | null;
  allDay: boolean;
  summary: string;
  description: string;
};

export type ReadResult =
  | { ok: true; events: CalendarEvent[]; total: number; truncated: boolean }
  | { ok: false; reason: "not_ics" | "empty" };

type Time = InstanceType<typeof ICAL.Time>;
type Component = InstanceType<typeof ICAL.Component>;

// The instant comes from the wall-clock fields: Z = UTC, a TZID Luxon knows =
// that zone, floating or unknown TZID (e.g. Windows names) = clinic zone.
function toDate(time: Time, tzid: string | undefined, clinicZone: string) {
  const zone =
    time.zone?.tzid === "UTC"
      ? "UTC"
      : !time.isDate && tzid && IANAZone.isValidZone(tzid)
        ? tzid
        : clinicZone;
  const { year, month, day } = time;
  const fields = time.isDate
    ? { year, month, day }
    : {
        year,
        month,
        day,
        hour: time.hour,
        minute: time.minute,
        second: time.second,
      };
  return DateTime.fromObject(fields, { zone }).toJSDate();
}

const tzidOf = (component: Component) => {
  const tzid = component.getFirstProperty("dtstart")?.getParameter("tzid");
  return typeof tzid === "string" ? tzid : undefined;
};

const text = (component: Component, name: string) => {
  const value = component.getFirstPropertyValue(name);
  return typeof value === "string" ? value : "";
};

const cancelled = (component: Component) =>
  text(component, "status").toUpperCase() === "CANCELLED";

export function readCalendar(
  input: string,
  opts: { now: Date; timezone: string },
): ReadResult {
  if (!/^\s*BEGIN:VCALENDAR/i.test(input))
    return { ok: false, reason: "not_ics" };
  let calendar: Component;
  try {
    calendar = new ICAL.Component(ICAL.parse(input));
  } catch {
    return { ok: false, reason: "not_ics" };
  }
  if (calendar.name !== "vcalendar") return { ok: false, reason: "not_ics" };

  const from = opts.now.getTime();
  const until = DateTime.fromJSDate(opts.now)
    .plus({ days: HORIZON_DAYS })
    .toMillis();
  const found: CalendarEvent[] = [];

  const vevents = calendar.getAllSubcomponents("vevent");
  // Changed occurrences (RECURRENCE-ID) are attached to their repeating event.
  const events: InstanceType<typeof ICAL.Event>[] = [];
  const recurring = new Map<string, InstanceType<typeof ICAL.Event>>();
  for (const vevent of vevents) {
    if (!vevent.hasProperty("dtstart") || vevent.hasProperty("recurrence-id"))
      continue;
    const event = new ICAL.Event(vevent);
    events.push(event);
    if (event.isRecurring()) recurring.set(event.uid, event);
  }
  for (const vevent of vevents) {
    if (!vevent.hasProperty("dtstart") || !vevent.hasProperty("recurrence-id"))
      continue;
    const master = recurring.get(text(vevent, "uid"));
    if (master) master.relateException(vevent);
    else events.push(new ICAL.Event(vevent));
  }

  const add = (
    source: Component,
    uid: string,
    start: Time,
    end: Time | null,
    tzid: string | undefined,
  ) => {
    const startsAt = toDate(start, tzid, opts.timezone);
    if (
      cancelled(source) ||
      startsAt.getTime() < from ||
      startsAt.getTime() > until
    )
      return;
    found.push({
      uid,
      startsAt,
      endsAt: end ? toDate(end, tzidOf(source) ?? tzid, opts.timezone) : null,
      allDay: start.isDate,
      summary: text(source, "summary"),
      description: text(source, "description"),
    });
  };
  const hasEnd = (c: Component) =>
    c.hasProperty("dtend") || c.hasProperty("duration");

  for (const [index, event] of events.entries()) {
    const tzid = tzidOf(event.component);
    // UID is mandatory in iCalendar; the fallback only keeps a broken export usable.
    const key = event.uid || `sem-uid-${index}`;
    if (!event.isRecurring()) {
      add(
        event.component,
        key,
        event.startDate,
        hasEnd(event.component) ? event.endDate : null,
        tzid,
      );
      continue;
    }
    if (cancelled(event.component)) continue;
    const iterator = event.iterator();
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const next = iterator.next();
      if (!next) break;
      // Stop once the series itself passes the horizon (a moved occurrence
      // can only shift by days, the series order is what bounds the loop).
      if (toDate(next, tzid, opts.timezone).getTime() > until) break;
      const details = event.getOccurrenceDetails(next);
      const source = details.item.component;
      const occurrenceTzid = tzidOf(source) ?? tzid;
      const startsAt = toDate(details.startDate, occurrenceTzid, opts.timezone);
      add(
        source,
        `${key}#${startsAt.toISOString()}`,
        details.startDate,
        hasEnd(source) || hasEnd(event.component) ? details.endDate : null,
        occurrenceTzid,
      );
    }
  }

  if (found.length === 0) return { ok: false, reason: "empty" };
  found.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return {
    ok: true,
    events: found.slice(0, MAX_EVENTS),
    total: found.length,
    truncated: found.length > MAX_EVENTS,
  };
}
