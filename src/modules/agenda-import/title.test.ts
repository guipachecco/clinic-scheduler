import { describe, expect, it } from "vitest";
import { readTitle } from "./title";

const MANICURE = "s-manicure";
const PE_E_MAO = "s-pe-e-mao";
const DESIGN = "s-design";
const ESCOVA = "s-escova";
const PE = "s-pe";
const S = [
  { id: MANICURE, name: "Manicure" },
  { id: PE_E_MAO, name: "Pé e mão" },
  { id: DESIGN, name: "Design de sobrancelha" },
  { id: ESCOVA, name: "Escova" },
];

describe("readTitle", () => {
  it("keeps the whole title as name when nothing matches", () => {
    expect(readTitle("Maria unha", "", S)).toEqual({
      name: "Maria unha",
      phone: null,
      serviceId: null,
    });
  });

  it("splits name and service, dropping separators", () => {
    expect(readTitle("Joana - pé e mão", "", S)).toEqual({
      name: "Joana",
      phone: null,
      serviceId: PE_E_MAO,
    });
  });

  it("takes a phone from the title and removes it", () => {
    expect(readTitle("Bia 11 98765-4321 escova", "", S)).toEqual({
      name: "Bia",
      phone: "+5511987654321",
      serviceId: ESCOVA,
    });
  });

  it("falls back to the description for the phone", () => {
    expect(readTitle("Lu", "tel (11) 97777-1212", S).phone).toBe(
      "+5511977771212",
    );
  });

  it("matches a service by one shared word", () => {
    expect(readTitle("Ana sobrancelha", "", S).serviceId).toBe(DESIGN);
  });

  it("returns no service on a tie", () => {
    expect(
      readTitle("Carla manicure pé", "", [...S, { id: PE, name: "Pé" }])
        .serviceId,
    ).toBeNull();
  });

  it("allows an empty name", () => {
    expect(readTitle("manicure", "", S)).toMatchObject({
      name: "",
      serviceId: MANICURE,
    });
  });

  it("splits separators attached to words", () => {
    expect(readTitle("Joana: escova", "", S)).toMatchObject({
      name: "Joana",
      serviceId: ESCOVA,
    });
    expect(readTitle("Joana/escova", "", S)).toMatchObject({
      name: "Joana",
      serviceId: ESCOVA,
    });
  });

  it("finds the phone when digits trail it", () => {
    expect(readTitle("Bia 11 98765-4321 14 30", "", S).phone).toBe(
      "+5511987654321",
    );
  });

  it("ignores CPFs but not plain 11-digit numbers", () => {
    expect(readTitle("Ana 123.456.789-09", "", S).phone).toBeNull();
    expect(readTitle("Ana cpf 12345678909", "", S).phone).toBeNull();
    expect(readTitle("Ana CPF: 11987654321", "", S).phone).toBeNull();
    expect(readTitle("Ana 11987654321", "", S).phone).toBe("+5511987654321");
  });

  it("does not truncate a run that fails as a whole", () => {
    expect(readTitle("Ana 12345678909", "", S).phone).toBeNull();
    expect(readTitle("Lu 11 88765-4321", "", S).phone).toBeNull();
  });

  it("keeps the phone when a short number follows it", () => {
    expect(readTitle("Ana 11987654321 14", "", S)).toMatchObject({
      name: "Ana 14",
      phone: "+5511987654321",
    });
    expect(readTitle("Ana 11987654321 2", "", S).phone).toBe("+5511987654321");
  });
});
