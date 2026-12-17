import { expect, it } from "vitest";

import { openInstallmentsShown } from "./open-installments";

const items = [
  ...Array.from({ length: 10 }, () => ({ dueDate: "2033-03-01" })),
  { dueDate: null },
];

it("com vendas, mostra as 8 primeiras com data", () => {
  const shown = openInstallmentsShown(items, true);
  expect(shown).toHaveLength(8);
  expect(shown.every((item) => item.dueDate !== null)).toBe(true);
});

it("sem vendas não há a lista A receber: mostra todas, até sem data", () => {
  expect(openInstallmentsShown(items, false)).toEqual(items);
});
