import { describe, expect, it } from "vitest";

import { visitAgo } from "./format";

describe("visitAgo", () => {
  const now = new Date("2027-01-30T12:00:00-03:00");
  it.each([
    ["2027-01-30T08:00:00-03:00", "hoje"],
    ["2027-01-29T23:30:00-03:00", "ontem"],
    ["2027-01-21T16:30:00-03:00", "há 9 dias"],
    ["2026-12-02T10:00:00-03:00", "há 59 dias"],
    ["2026-11-30T10:00:00-03:00", "há 2 meses"],
    ["2026-01-30T10:00:00-03:00", "há 1 ano"],
    ["2024-06-01T10:00:00-03:00", "há 2 anos"],
  ])("%s -> %s", (date, label) => {
    expect(visitAgo(new Date(date), now)).toBe(label);
  });
});
