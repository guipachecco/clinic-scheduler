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
});
