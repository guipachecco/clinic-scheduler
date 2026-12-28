import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";

import { nextOpenTime } from "./next-open";

const shifts = [
  { start: "08:00", end: "12:00" },
  { start: "13:00", end: "20:00" },
];
// Monday to Friday; Saturday and Sunday closed.
const week = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  intervals: weekday >= 1 && weekday <= 5 ? shifts : [],
}));
const next = (iso: string, hours = week) =>
  nextOpenTime(DateTime.fromISO(iso), hours).toFormat("yyyy-MM-dd HH:mm");

describe("nextOpenTime", () => {
  it("keeps a time inside the opening hours", () => {
    expect(next("2026-12-22T15:00")).toBe("2026-12-22 15:00");
  });
  it("moves to the opening, over lunch, the night and the weekend", () => {
    expect(next("2026-12-22T06:00")).toBe("2026-12-22 08:00");
    expect(next("2026-12-22T12:00")).toBe("2026-12-22 13:00");
    expect(next("2026-12-22T23:00")).toBe("2026-12-23 08:00");
    expect(next("2026-12-25T20:00")).toBe("2026-12-28 08:00");
  });
  it("leaves the time alone when no hours are set", () => {
    expect(next("2026-12-22T23:00", [])).toBe("2026-12-22 23:00");
  });
});
