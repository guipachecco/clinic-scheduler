import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { readCalendar } from "./ics";

const o = {
  now: new Date("2026-12-17T12:00:00-03:00"),
  timezone: "America/Sao_Paulo",
};

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}.ics`, import.meta.url), "utf8");

function eventsOf(name: string) {
  const r = readCalendar(fixture(name), o);
  if (!r.ok) throw new Error(`expected events, got ${r.reason}`);
  return r.events;
}

const byUid = (name: string, uid: string) => {
  const ev = eventsOf(name).find((e) => e.uid === uid);
  if (!ev) throw new Error(`no event ${uid}`);
  return ev;
};

// A calendar with `count` events, one per hour starting tomorrow (UTC times).
function manyEvents(count: number) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Teste//PT"];
  for (let i = 0; i < count; i++) {
    const start = new Date(Date.UTC(2026, 11, 18, 10) + i * 3_600_000);
    const stamp = start.toISOString().replace(/[-:]|\.\d{3}/g, "");
    lines.push(
      "BEGIN:VEVENT",
      `UID:muitos-${i}`,
      `DTSTART:${stamp}`,
      `SUMMARY:Cliente ${i}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

describe("readCalendar", () => {
  it("reads an iCloud event with TZID and VTIMEZONE", () => {
    const ev = byUid("icloud", "6B1C2E0A-1F3D-4C55-9A10-ICLOUD-0001");
    expect(ev.startsAt.toISOString()).toBe("2026-12-18T17:00:00.000Z"); // 14:00 in São Paulo
    expect(ev.endsAt?.toISOString()).toBe("2026-12-18T18:00:00.000Z");
    expect(ev).toMatchObject({
      allDay: false,
      summary: "Maria unha",
      description: "Pé e mão, esmalte vermelho",
    });
  });

  it("reads a Google event in UTC", () => {
    const ev = byUid("google", "0a1b2c3d4e5f6g7h8i9j@google.com");
    expect(ev.startsAt.toISOString()).toBe("2026-12-19T13:00:00.000Z");
    expect(ev.endsAt?.toISOString()).toBe("2026-12-19T14:00:00.000Z");
    expect(ev.summary).toBe("Ana corte");
  });

  it("converts TZID=America/New_York to the right instant", () => {
    // 15/03/2027 is the day after New York moves to EDT (-04:00).
    const ev = byUid("icloud", "6B1C2E0A-1F3D-4C55-9A10-ICLOUD-0002");
    expect(ev.startsAt.toISOString()).toBe("2027-03-15T14:00:00.000Z");
  });

  it("reads a floating time in the clinic timezone", () => {
    const ev = byUid("allday", "samsung-flutuante-0002");
    expect(ev.startsAt.toISOString()).toBe("2026-12-22T19:00:00.000Z");
    expect(ev.allDay).toBe(false);
  });

  it("treats a date-only event as all-day", () => {
    const ev = byUid("allday", "samsung-diainteiro-0001");
    expect(ev.allDay).toBe(true);
    expect(ev.startsAt.toISOString()).toBe("2026-12-24T03:00:00.000Z");
  });

  it("expands a weekly RRULE up to 90 days with distinct uids", () => {
    const r = readCalendar(fixture("repeat"), o);
    if (!r.ok) throw new Error(r.reason);
    expect(r.events.length).toBe(13);
    expect(new Set(r.events.map((e) => e.uid)).size).toBe(13);
    expect(r.events[0]).toMatchObject({
      uid: "semanal-dona-lurdes@google.com#2026-12-18T12:00:00.000Z",
      summary: "Dona Lurdes escova",
    });
    expect(r.events[0].endsAt?.toISOString()).toBe("2026-12-18T13:00:00.000Z");
    expect(r.events[12].startsAt.toISOString()).toBe(
      "2027-03-12T12:00:00.000Z",
    );
  });

  it("skips EXDATE occurrences and STATUS:CANCELLED events", () => {
    const withExdate = fixture("repeat").replace(
      "RRULE:FREQ=WEEKLY;BYDAY=FR",
      "RRULE:FREQ=WEEKLY;BYDAY=FR\nEXDATE;TZID=America/Sao_Paulo:20261225T090000",
    );
    const r = readCalendar(withExdate, o);
    if (!r.ok) throw new Error(r.reason);
    expect(r.events.length).toBe(12);
    expect(r.events.map((e) => e.startsAt.toISOString())).not.toContain(
      "2026-12-25T12:00:00.000Z",
    );

    expect(eventsOf("google").map((e) => e.uid)).not.toContain(
      "cancelado0001@google.com",
    );
  });

  it("moves an occurrence changed with RECURRENCE-ID", () => {
    const moved = fixture("repeat").replace(
      "END:VCALENDAR",
      [
        "BEGIN:VEVENT",
        "UID:semanal-dona-lurdes@google.com",
        "RECURRENCE-ID;TZID=America/Sao_Paulo:20261218T090000",
        "DTSTART;TZID=America/Sao_Paulo:20261219T110000",
        "DTEND;TZID=America/Sao_Paulo:20261219T120000",
        "SUMMARY:Dona Lurdes escova (sábado)",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\n"),
    );
    const r = readCalendar(moved, o);
    if (!r.ok) throw new Error(r.reason);
    expect(r.events.length).toBe(13);
    // The uid keeps the original slot (Friday 09:00), so moving it again
    // later does not duplicate the import.
    expect(r.events[0]).toMatchObject({
      uid: "semanal-dona-lurdes@google.com#2026-12-18T12:00:00.000Z",
      summary: "Dona Lurdes escova (sábado)",
    });
    expect(r.events[0].startsAt.toISOString()).toBe("2026-12-19T14:00:00.000Z");
  });

  it("skips a malformed event and reads the rest of the file", () => {
    const broken = fixture("google").replace(
      "END:VCALENDAR",
      [
        "BEGIN:VEVENT",
        "UID:regra-invalida@teste",
        "DTSTART:20261221T130000Z",
        "RRULE:FREQ=BOGUS",
        "SUMMARY:Quebrado 1",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:until-invalido@teste",
        "DTSTART:20261221T130000Z",
        "RRULE:FREQ=DAILY;UNTIL=garbage",
        "SUMMARY:Quebrado 2",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    const r = readCalendar(broken, o);
    if (!r.ok) throw new Error(r.reason);
    expect(r.events.map((e) => e.uid)).toEqual([
      "0a1b2c3d4e5f6g7h8i9j@google.com",
    ]);
  });

  it("walks RRULEs with one budget for the whole file", () => {
    // 50 never-ending minutely series started years ago: without a file-wide
    // budget this walks a million steps.
    const series = Array.from({ length: 50 }, (_, i) =>
      [
        "BEGIN:VEVENT",
        `UID:minuto-${i}@teste`,
        "DTSTART:20200101T000000Z",
        "RRULE:FREQ=MINUTELY",
        "SUMMARY:Sem fim",
        "END:VEVENT",
      ].join("\r\n"),
    );
    const hostile = fixture("google").replace(
      "END:VCALENDAR",
      [...series, "END:VCALENDAR"].join("\r\n"),
    );
    const started = performance.now();
    const r = readCalendar(hostile, o);
    expect(performance.now() - started).toBeLessThan(2000);
    // The budget ran out before the series ended: say the list is incomplete.
    expect(r).toMatchObject({ ok: true, truncated: true });
    if (r.ok)
      expect(r.events.map((e) => e.uid)).toContain(
        "0a1b2c3d4e5f6g7h8i9j@google.com",
      );
  });

  it("drops events that already started", () => {
    expect(eventsOf("google").map((e) => e.uid)).toEqual([
      "0a1b2c3d4e5f6g7h8i9j@google.com",
    ]);
  });

  it("caps at 500 and reports the total", () => {
    const r = readCalendar(manyEvents(620), o);
    expect(r).toMatchObject({ ok: true, truncated: true, total: 620 });
    if (!r.ok) return;
    expect(r.events.length).toBe(500);
    expect(r.events[0].uid).toBe("muitos-0");
  });

  it("reports an empty calendar when nothing is from now on", () => {
    const past = fixture("google").replaceAll("2026", "2025");
    expect(readCalendar(past, o)).toEqual({ ok: false, reason: "empty" });
  });

  it("rejects text that is not a calendar", () => {
    expect(readCalendar("<html>", o)).toEqual({ ok: false, reason: "not_ics" });
    expect(readCalendar("BEGIN:VCALENDAR\nlixo", o)).toEqual({
      ok: false,
      reason: "not_ics",
    });
  });
});
