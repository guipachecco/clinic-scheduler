import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { COMPARISON, formatBRL, planFromParam, pricingFor } from "./pricing";

describe("pricingFor", () => {
  test("shows the regular price only, before and after the launch date", () => {
    for (const d of ["2027-01-01T02:59:00Z", "2027-01-01T03:00:00Z"]) {
      const r = pricingFor(new Date(d));
      expect(r.plans.map((p) => [p.name, p.price, p.regularPrice])).toEqual([
        ["Vírgula", "R$ 44,90", null],
        ["Ponto", "R$ 69,90", null],
        ["Ponto Final", "R$ 149,90", null],
      ]);
    }
  });
  test("no landing file still sells the old R$ 5 first month", () => {
    for (const f of readdirSync(__dirname)) {
      if (!/\.tsx?$/.test(f) || f.endsWith(".test.ts")) continue;
      expect(readFileSync(join(__dirname, f), "utf8"), f).not.toMatch(
        /R\$ 5(,00)?\b(?![\d,])/,
      );
    }
  });
  test("each plan card opens the WhatsApp naming that plan", () => {
    const [virgula, , pontoFinal] = pricingFor(new Date("2026-11-12")).plans;
    expect(virgula!.ctaLabel).toBe("Quero o Vírgula");
    expect(new URL(pontoFinal!.ctaHref).searchParams.get("text")).toBe(
      "Oi! Vi o site da Zemana e quero o plano Ponto Final.",
    );
  });
  test("planFromParam accepts only plan ids", () => {
    expect(planFromParam("ponto")).toBe("ponto");
    for (const v of ["x", "", undefined, ["ponto"]]) {
      expect(planFromParam(v)).toBeUndefined();
    }
  });
  test("WhatsApp messages included: 50, 150 and 300", () => {
    const plans = pricingFor(new Date("2026-11-12")).plans;
    expect(plans.map((p) => p.messages)).toEqual([50, 150, 300]);
  });
  test("comparison table has one cell per plan", () => {
    for (const row of COMPARISON) expect(row.cells).toHaveLength(3);
  });
  test("audiences name a way of working, not a profession", () => {
    const text = JSON.stringify(
      pricingFor(new Date("2026-11-12")),
    ).toLowerCase();
    for (const word of ["manicure", "clínica", "massoterap", "acupunt"]) {
      expect(text).not.toContain(word);
    }
  });
});
test("formatBRL", () => {
  expect(formatBRL(2990)).toBe("R$ 29,90");
  expect(formatBRL(9900)).toBe("R$ 99,00");
  expect(formatBRL(17)).toBe("R$ 0,17");
});
