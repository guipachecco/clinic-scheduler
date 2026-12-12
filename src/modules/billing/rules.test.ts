import { describe, expect, it } from "vitest";
import { SLUG_PATTERN } from "@/modules/clinics/fields";
import {
  addOneMonth,
  billingStage,
  planPriceCents,
  slugFromName,
  withSuffix,
  type BillingRow,
} from "./rules";

describe("planPriceCents", () => {
  it("usa o preço de lançamento até o fim de 2026", () => {
    expect(planPriceCents("virgula", "2026-12-31")).toBe(2990);
  });
  it("usa o preço normal a partir de 01/01/2027", () => {
    expect(planPriceCents("virgula", "2027-01-01")).toBe(4490);
    expect(planPriceCents("ponto-final", "2027-01-12")).toBe(14990);
  });
});

describe("addOneMonth", () => {
  it("ajusta fim de mês", () => {
    expect(addOneMonth("2027-01-31")).toBe("2027-02-28");
  });
  it("soma um mês", () => {
    expect(addOneMonth("2026-12-12")).toBe("2027-01-12");
  });
});

const row = (r: Partial<BillingRow>): BillingRow => ({
  status: "active",
  paidThrough: null,
  overdueSince: null,
  nextDueDate: null,
  ...r,
});

describe("billingStage", () => {
  it("sem linha nunca bloqueia", () => {
    expect(billingStage(null, "2027-01-20")).toBe("ok");
  });
  it("ativa: ok antes do vencimento, due no dia", () => {
    const r = row({ nextDueDate: "2027-01-12" });
    expect(billingStage(r, "2027-01-11")).toBe("ok");
    expect(billingStage(r, "2027-01-12")).toBe("due");
  });
  it("ativa com vencimento passado (webhook perdido) conta atraso", () => {
    const r = row({ nextDueDate: "2027-01-12" });
    expect(billingStage(r, "2027-01-15")).toBe("late");
    expect(billingStage(r, "2027-01-19")).toBe("read_only");
  });
  it("em atraso: due, late, read_only", () => {
    const r = row({ status: "overdue", overdueSince: "2027-01-12" });
    expect(billingStage(r, "2027-01-14")).toBe("due");
    expect(billingStage(r, "2027-01-15")).toBe("late");
    expect(billingStage(r, "2027-01-18")).toBe("late");
    expect(billingStage(r, "2027-01-19")).toBe("read_only");
  });
  it("em atraso sem overdueSince usa nextDueDate; sem nada, ok", () => {
    expect(
      billingStage(
        row({ status: "overdue", nextDueDate: "2027-01-12" }),
        "2027-01-19",
      ),
    ).toBe("read_only");
    expect(billingStage(row({ status: "overdue" }), "2027-01-19")).toBe("ok");
  });
  it("cancelada: ok até paidThrough, depois read_only", () => {
    const r = row({ status: "cancelled", paidThrough: "2027-02-12" });
    expect(billingStage(r, "2027-02-12")).toBe("ok");
    expect(billingStage(r, "2027-02-13")).toBe("read_only");
  });
  it("cancelada sem paidThrough é read_only", () => {
    expect(billingStage(row({ status: "cancelled" }), "2027-02-12")).toBe(
      "read_only",
    );
  });
});

describe("slugs", () => {
  it("slugFromName tira acentos e símbolos", () => {
    expect(slugFromName("Studio Ângela Nails!")).toBe("studio-angela-nails");
  });
  it("slugFromName respeita padrão e limite de 40", () => {
    const s = slugFromName("  --A very long clinic name ".repeat(5));
    expect(s.length).toBeLessThanOrEqual(40);
    expect(SLUG_PATTERN.test(s)).toBe(true);
  });
  it("withSuffix acrescenta e corta pra caber", () => {
    expect(withSuffix("studio", 2)).toBe("studio-2");
    const long = withSuffix("a".repeat(40), 12);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("-12")).toBe(true);
  });
});
