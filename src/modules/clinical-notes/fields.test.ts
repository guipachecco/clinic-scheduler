import { describe, expect, it } from "vitest";

import { addendumSchema, noteInputSchema, type NoteInput } from "./fields";

const valid: NoteInput = {
  professionalId: "00000000-0000-4000-8000-000000000001",
  performedOn: "2026-12-04",
  procedure: "Limpeza de pele",
  complication: "",
  guidance: "",
  nextSteps: "",
  products: [{ name: "Ácido fictício", quantity: 1, lot: "L1", expiry: "" }],
};

describe("noteInputSchema", () => {
  it("accepts a valid note and trims the texts", () => {
    const parsed = noteInputSchema.parse({
      ...valid,
      procedure: "  Limpeza  ",
      products: [{ name: " Creme ", quantity: null, lot: " L2 ", expiry: "" }],
    });
    expect(parsed.procedure).toBe("Limpeza");
    expect(parsed.products[0]).toEqual({
      name: "Creme",
      quantity: null,
      lot: "L2",
      expiry: "",
    });
  });

  it("refuses a text of 4001 characters", () => {
    expect(
      noteInputSchema.safeParse({ ...valid, guidance: "x".repeat(4001) })
        .success,
    ).toBe(false);
  });

  it("refuses 31 products", () => {
    expect(
      noteInputSchema.safeParse({
        ...valid,
        products: Array.from({ length: 31 }, () => valid.products[0]),
      }).success,
    ).toBe(false);
  });

  it("refuses quantity 0 and a product without a name", () => {
    const product = valid.products[0]!;
    expect(
      noteInputSchema.safeParse({
        ...valid,
        products: [{ ...product, quantity: 0 }],
      }).success,
    ).toBe(false);
    expect(
      noteInputSchema.safeParse({
        ...valid,
        products: [{ ...product, name: "  " }],
      }).success,
    ).toBe(false);
  });

  it("refuses a malformed date or professional", () => {
    expect(
      noteInputSchema.safeParse({ ...valid, performedOn: "04/12/2026" })
        .success,
    ).toBe(false);
    expect(
      noteInputSchema.safeParse({ ...valid, professionalId: "x" }).success,
    ).toBe(false);
  });
});

describe("addendumSchema", () => {
  it("needs some text, up to 4000 characters", () => {
    expect(addendumSchema.safeParse("   ").success).toBe(false);
    expect(addendumSchema.safeParse("x".repeat(4001)).success).toBe(false);
    expect(addendumSchema.parse(" Correção ")).toBe("Correção");
  });
});
