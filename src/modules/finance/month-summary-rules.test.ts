import { describe, expect, it } from "vitest";

import {
  changePct,
  incomeLinesFrom,
  pickTip,
  previousMonth,
  roundPercents,
  splitPayment,
} from "./month-summary-rules";

describe("incomeLinesFrom", () => {
  it("adds up to money in, a line left negative by a reversal included", () => {
    const lines = incomeLinesFrom([
      { label: "Outros recebimentos", cents: 1000 },
      { label: "Pacote", cents: -500 },
      { label: "Pé e mão", cents: 0 },
    ]);
    expect(lines).toEqual([
      { label: "Outros recebimentos", cents: 1000, pct: 100 },
      { label: "Estornos de outros meses", cents: -500, pct: null },
    ]);
    expect(lines.reduce((s, l) => s + l.cents, 0)).toBe(500);
  });
});

describe("roundPercents", () => {
  it("gives whole numbers that add up to 100", () => {
    expect(roundPercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(roundPercents([2000, 500, 300, 200])).toEqual([67, 17, 10, 6]);
    expect(roundPercents([3100, 2400, 620])).toEqual([51, 39, 10]);
  });

  it("gives zeros when there is nothing", () => {
    expect(roundPercents([0, 0])).toEqual([0, 0]);
    expect(roundPercents([])).toEqual([]);
  });
});

describe("splitPayment", () => {
  it("splits by each item's value, the leftover cent to the largest", () => {
    expect(
      splitPayment(1000, [
        { label: "Unha em gel", cents: 600 },
        { label: "Produtos", cents: 400 },
      ]),
    ).toEqual([
      { label: "Unha em gel", cents: 600 },
      { label: "Produtos", cents: 400 },
    ]);
    expect(
      splitPayment(100, [
        { label: "A", cents: 1 },
        { label: "B", cents: 1 },
        { label: "C", cents: 1 },
      ]),
    ).toEqual([
      { label: "A", cents: 34 },
      { label: "B", cents: 33 },
      { label: "C", cents: 33 },
    ]);
  });

  it("keeps a negative amount (a reversal) negative", () => {
    expect(
      splitPayment(-500, [
        { label: "A", cents: 300 },
        { label: "B", cents: 200 },
      ]),
    ).toEqual([
      { label: "A", cents: -300 },
      { label: "B", cents: -200 },
    ]);
  });

  it("puts the whole amount on one line when the items are worth nothing", () => {
    expect(splitPayment(500, [{ label: "A", cents: 0 }])).toEqual([
      { label: "A", cents: 500 },
    ]);
  });
});

describe("previousMonth and changePct", () => {
  it("steps back across the year", () => {
    expect(previousMonth("2027-01-01")).toBe("2026-12");
    expect(previousMonth("2026-12-11")).toBe("2026-11");
  });

  it("gives no percentage when last month had nothing", () => {
    expect(changePct(11200, 10000)).toBe(12);
    expect(changePct(9000, 10000)).toBe(-10);
    expect(changePct(500, 0)).toBeNull();
  });
});

describe("pickTip", () => {
  const base = {
    noShowRate: 0.2,
    returnRate: 0.4,
    averages: { no_show_rate: 0.1, return_rate: 0.6 },
    depositOn: false,
    anyServiceWithReturn: false,
    remindersOn: false,
  };

  it("takes the first rule that matches, in order", () => {
    expect(pickTip(base)?.kind).toBe("deposit");
    expect(pickTip({ ...base, depositOn: true })?.kind).toBe("returns");
    expect(
      pickTip({ ...base, depositOn: true, anyServiceWithReturn: true })?.kind,
    ).toBe("reminders");
  });

  it("gives no tip when nothing matches", () => {
    expect(
      pickTip({
        ...base,
        depositOn: true,
        anyServiceWithReturn: true,
        remindersOn: true,
      }),
    ).toBeNull();
  });

  it("skips the rules that need an average when there is none", () => {
    expect(pickTip({ ...base, averages: {}, remindersOn: true })).toBeNull();
    expect(pickTip({ ...base, averages: {} })?.kind).toBe("reminders");
  });
});
