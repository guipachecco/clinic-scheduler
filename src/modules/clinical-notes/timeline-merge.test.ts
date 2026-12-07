import { describe, expect, it } from "vitest";

import { mergeTimeline, type TimelineItem } from "./timeline-merge";

const item = (
  kind: TimelineItem["kind"],
  id: string,
  on: string,
  at = `${on}T12:00:00Z`,
): TimelineItem => ({
  kind,
  id,
  on,
  at: new Date(at),
  title: id,
  detail: null,
  href: null,
});

describe("mergeTimeline", () => {
  const appointments = [
    item("appointment", "a1", "2026-11-01"),
    item("appointment", "a2", "2026-12-01", "2026-12-01T09:00:00Z"),
  ];
  const notes = [item("note", "n1", "2026-12-01", "2026-12-01T15:00:00Z")];
  const payments = [item("payment", "p1", "2026-11-15")];

  it("orders by day, then by time, newest first", () => {
    expect(
      mergeTimeline([appointments, notes, payments], null, 100).map(
        (i) => i.id,
      ),
    ).toEqual(["n1", "a2", "p1", "a1"]);
  });

  it("keeps only the chosen kind", () => {
    expect(
      mergeTimeline([appointments, notes, payments], "appointment", 100).map(
        (i) => i.id,
      ),
    ).toEqual(["a2", "a1"]);
  });

  it("stops at the limit", () => {
    expect(
      mergeTimeline([appointments, notes, payments], null, 2).map((i) => i.id),
    ).toEqual(["n1", "a2"]);
  });
});
