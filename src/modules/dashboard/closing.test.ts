import { describe, expect, it } from "vitest";

import { closingStep, drawerCash, drawerText, reportText } from "./closing";

const now = new Date("2027-01-22T19:00:00-03:00");
const over = new Date("2027-01-22T18:00:00-03:00");
const later = new Date("2027-01-22T20:00:00-03:00");

it("asks for what each appointment still needs", () => {
  expect(closingStep({ status: "confirmed", endsAt: over }, true, now)).toBe(
    "came",
  );
  expect(closingStep({ status: "confirmed", endsAt: later }, true, now)).toBe(
    "ahead",
  );
  expect(closingStep({ status: "requested", endsAt: over }, false, now)).toBe(
    "answer",
  );
  expect(closingStep({ status: "completed", endsAt: over }, true, now)).toBe(
    "pay",
  );
  expect(closingStep({ status: "completed", endsAt: over }, false, now)).toBe(
    "done",
  );
  expect(closingStep({ status: "no_show", endsAt: over }, true, now)).toBe(
    "done",
  );
});

it("says whether the drawer matches", () => {
  expect(drawerText(0)).toBe("Bateu certinho");
  expect(drawerText(-1000)).toMatch(/^Faltam R\$\s10,00$/);
  expect(drawerText(550)).toMatch(/^Sobram R\$\s5,50$/);
});

it("writes the day's report, with money only when there is any to tell", () => {
  const base = { dayText: "Sexta-feira", came: 4, missed: 1 };
  expect(
    reportText("Studio Aurora", { ...base, received: null, drawerCents: null }),
  ).toBe("*Studio Aurora* · Sexta-feira\n\nAtendimentos: 4\nFaltas: 1");
  const full = reportText("Studio Aurora", {
    ...base,
    received: { cents: 54000, methods: [{ name: "Pix", cents: 54000 }] },
    drawerCents: -1000,
  });
  expect(full).toMatch(/Pix: R\$\s540,00/);
  expect(full).toMatch(/Gaveta: Faltam R\$\s10,00$/);
});

describe("drawerCash", () => {
  it("adds the cash that came in and takes out what was paid in cash", () => {
    expect(
      drawerCash([
        { methodName: "Dinheiro", amountCents: 9000 },
        { methodName: "Pix", amountCents: 28000 },
        { methodName: "dinheiro", amountCents: -2500 },
      ]),
    ).toBe(6500);
    expect(drawerCash([])).toBe(0);
  });
});
