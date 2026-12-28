export const LOSS_WEEKS = 4;

// What empty hours cost in four weeks, and how many saved ones pay the plan.
export function lossFor(price: number, perWeek: number, planCents: number) {
  return {
    lost: price * perWeek * LOSS_WEEKS,
    toPayPlan: Math.ceil(planCents / (price * 100)),
  };
}
