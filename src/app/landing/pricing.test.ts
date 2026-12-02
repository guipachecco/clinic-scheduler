import { describe, expect, test } from "vitest";

import { COMPARISON, formatBRL, pricingFor } from "./pricing";

describe("pricingFor", () => {
  test("launch prices until 31/12/2026 23:59 in São Paulo", () => {
    const r = pricingFor(new Date("2027-01-01T02:59:00Z"));
    expect(r.launch).toBe(true);
    expect(r.plans.map((p) => [p.name, p.price, p.regularPrice])).toEqual([
      ["Vírgula", "R$ 29,90", "R$ 44,90"],
      ["Ponto", "R$ 59,90", "R$ 69,90"],
      ["Ponto Final", "R$ 99,00", "R$ 149,90"],
    ]);
  });
  test("regular prices from 01/01/2027 00:00 in São Paulo", () => {
    const r = pricingFor(new Date("2027-01-01T03:00:00Z"));
    expect(r.launch).toBe(false);
    expect(r.plans.map((p) => [p.price, p.regularPrice])).toEqual([
      ["R$ 44,90", null],
      ["R$ 69,90", null],
      ["R$ 149,90", null],
    ]);
  });
  test("each plan opens WhatsApp naming the plan", () => {
    const [virgula, , pontoFinal] = pricingFor(new Date("2026-11-12")).plans;
    expect(virgula!.ctaLabel).toBe("Quero o Vírgula");
    expect(decodeURIComponent(pontoFinal!.ctaHref)).toBe(
      "https://wa.me/5547991037244?text=Oi! Quero o plano Ponto Final da Zemana.",
    );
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
