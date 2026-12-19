import ICAL from "ical.js";
import { DateTime, IANAZone } from "luxon";

export const MAX_EVENTS = 500;
export const HORIZON_DAYS = 90;
// RRULE steps walked per file (all repeating events together): enough for a
// few daily series started years ago; past that the walk just stops.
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

const DAY_MS = 86_400_000;

// Wall-clock fields read as UTC: within ±14 h of the real instant, and far
// cheaper than Luxon, so it is good enough to skip or stop the RRULE walk.
const roughMs = (t: Time) =>
  Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);

// The VEVENTs of the file. When the whole file does not parse (ical.js throws
// on e.g. a bad RRULE), each VEVENT is parsed alone and the broken ones skipped.
function veventsOf(input: string): Component[] | null {
  try {
    const calendar = new ICAL.Component(ICAL.parse(input));
    return calendar.name === "vcalendar"
      ? calendar.getAllSubcomponents("vevent")
      : null;
  } catch {
    const blocks = input.match(/^BEGIN:VEVENT\b[\s\S]*?^END:VEVENT\b/gim) ?? [];
    const vevents = blocks.flatMap((block) => {
      try {
        const wrapped = `BEGIN:VCALENDAR\r\n${block}\r\nEND:VCALENDAR`;
        return new ICAL.Component(ICAL.parse(wrapped)).getAllSubcomponents(
          "vevent",
        );
      } catch {
        return [];
      }
    });
    return vevents.length > 0 ? vevents : null;
  }
}

export function readCalendar(
  input: string,
  opts: { now: Date; timezone: string },
): ReadResult {
  if (!/^\s*BEGIN:VCALENDAR/i.test(input))
    return { ok: false, reason: "not_ics" };
  const vevents = veventsOf(input);
  if (!vevents) return { ok: false, reason: "not_ics" };

  const from = opts.now.getTime();
  const until = DateTime.fromJSDate(opts.now)
    .plus({ days: HORIZON_DAYS })
    .toMillis();
  const found: CalendarEvent[] = [];
  // Shared by every repeating event of the file, so a hostile file with many
  // RRULEs cannot keep the CPU busy (ical.js needs ~1 s per 20k steps).
  // shortcut: series that started years ago share it, raise it if real files run out.
  let budget = MAX_ITERATIONS;
  let exhausted = false;

  // Changed occurrences (RECURRENCE-ID) are attached to their repeating event.
  const events: InstanceType<typeof ICAL.Event>[] = [];
  const recurring = new Map<string, InstanceType<typeof ICAL.Event>>();
  const masters = vevents.filter((v) => !v.hasProperty("recurrence-id"));
  const changed = vevents.filter((v) => v.hasProperty("recurrence-id"));
  for (const vevent of masters) {
    try {
      if (!vevent.hasProperty("dtstart")) continue;
      const event = new ICAL.Event(vevent);
      events.push(event);
      if (event.isRecurring()) recurring.set(event.uid, event);
    } catch {
      // A malformed event is skipped; the rest of the file is still read.
    }
  }
  for (const vevent of changed) {
    try {
      if (!vevent.hasProperty("dtstart")) continue;
      const master = recurring.get(text(vevent, "uid"));
      if (master) master.relateException(vevent);
      else events.push(new ICAL.Event(vevent));
    } catch {
      // Same as above.
    }
  }

  const build = (
    source: Component,
    uid: string,
    start: Time,
    end: Time | null,
    tzid: string | undefined,
  ): CalendarEvent | null => {
    const startsAt = toDate(start, tzid, opts.timezone);
    if (
      cancelled(source) ||
      startsAt.getTime() < from ||
      startsAt.getTime() > until
    )
      return null;
    return {
      uid,
      startsAt,
      endsAt: end ? toDate(end, tzidOf(source) ?? tzid, opts.timezone) : null,
      allDay: start.isDate,
      summary: text(source, "summary"),
      description: text(source, "description"),
    };
  };
  const hasEnd = (c: Component) =>
    c.hasProperty("dtend") || c.hasProperty("duration");

  for (const [index, event] of events.entries()) {
    // An event is read whole or not at all: a throw drops only that event.
    const own: CalendarEvent[] = [];
    try {
      const tzid = tzidOf(event.component);
      // UID is mandatory in iCalendar; the fallback only keeps a broken export usable.
      const key = event.uid || `sem-uid-${index}`;
      const keep = (e: CalendarEvent | null) => e && own.push(e);
      if (!event.isRecurring()) {
        keep(
          build(
            event.component,
            key,
            event.startDate,
            hasEnd(event.component) ? event.endDate : null,
            tzid,
          ),
        );
      } else if (!cancelled(event.component)) {
        const hasChanges = Object.keys(event.exceptions).length > 0;
        const iterator = event.iterator();
        while (true) {
          if (budget <= 0) {
            exhausted = true;
            break;
          }
          budget--;
          const next = iterator.next();
          if (!next) break;
          const rough = roughMs(next);
          // Changed occurrences move by days at most; the series order bounds the walk.
          if (rough > until + DAY_MS) break;
          if (rough < from - DAY_MS && !hasChanges) continue;
          const details = event.getOccurrenceDetails(next);
          const source = details.item.component;
          // The uid comes from the original slot, so moving it again keeps it.
          const slot = toDate(next, tzid, opts.timezone);
          keep(
            build(
              source,
              `${key}#${slot.toISOString()}`,
              details.startDate,
              hasEnd(source) || hasEnd(event.component)
                ? details.endDate
                : null,
              tzidOf(source) ?? tzid,
            ),
          );
        }
      }
    } catch {
      continue;
    }
    found.push(...own);
  }

  if (found.length === 0) return { ok: false, reason: "empty" };
  found.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return {
    ok: true,
    events: found.slice(0, MAX_EVENTS),
    total: found.length,
    truncated: exhausted || found.length > MAX_EVENTS,
  };
}
