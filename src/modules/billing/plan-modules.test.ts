import { describe, expect, it } from "vitest";

import {
  lowestPlanWith,
  modulesAfterChange,
  planModules,
  planRank,
} from "./plan-modules";

const BASE = ["online_booking", "loyalty", "reviews"];

describe("recursos por plano", () => {
  it("módulos de cada plano", () => {
    expect(new Set(planModules("virgula"))).toEqual(new Set(BASE));
    expect(new Set(planModules("ponto"))).toEqual(
      new Set([...BASE, "finance", "team"]),
    );
    expect(new Set(planModules("ponto-final"))).toEqual(
      new Set([...BASE, "finance", "team", "sales", "anamnesis", "products"]),
    );
  });

  it("ordena os planos", () => {
    expect(planRank("virgula")).toBeLessThan(planRank("ponto"));
    expect(planRank("ponto")).toBeLessThan(planRank("ponto-final"));
  });

  it("subir só acrescenta: mantém a exceção do root e o prontuário", () => {
    expect(
      modulesAfterChange(["products", "clinical"], "virgula", "ponto"),
    ).toEqual(["products", "finance", "team", "clinical"]);
  });

  it("descer ajusta só os módulos que dependem do plano", () => {
    // reviews was turned off by root and stays off; clinical stays on.
    expect(
      modulesAfterChange(
        [
          "products",
          "finance",
          "online_booking",
          "loyalty",
          "sales",
          "team",
          "clinical",
        ],
        "ponto-final",
        "virgula",
      ),
    ).toEqual(["online_booking", "loyalty", "clinical"]);
  });

  it("diz o menor plano que tem o módulo", () => {
    expect(lowestPlanWith("finance")).toBe("ponto");
    expect(lowestPlanWith("sales")).toBe("ponto-final");
    expect(lowestPlanWith("clinical")).toBeNull();
  });
});
