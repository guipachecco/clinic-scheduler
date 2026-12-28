import { expect, test } from "vitest";

import { lossFor } from "./loss";

test("lossFor multiplies four weeks and rounds up what pays the plan", () => {
  expect(lossFor(80, 3, 4490)).toEqual({ lost: 960, toPayPlan: 1 });
  expect(lossFor(20, 1, 4490)).toEqual({ lost: 80, toPayPlan: 3 });
});
