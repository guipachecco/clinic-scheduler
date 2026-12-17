import type { PlanId } from "@/app/landing/pricing";
import { modulesSchema, type ClinicModule } from "@/modules/clinics/modules";

// What each Zemana plan turns on in clinics.modules. Pure: shared by the
// sign-up, the plan change and the panel's "Plano Ponto" labels.

export const PLAN_ORDER: readonly PlanId[] = [
  "virgula",
  "ponto",
  "ponto-final",
];

const BASE: readonly ClinicModule[] = ["online_booking", "loyalty", "reviews"];

// The modules that depend on the plan; the base ones and the clinical record
// are never touched by a plan change.
const EXTRA: Record<PlanId, readonly ClinicModule[]> = {
  virgula: [],
  ponto: ["finance", "team"],
  "ponto-final": ["finance", "team", "sales", "anamnesis", "products"],
};

export const planRank = (plan: PlanId) => PLAN_ORDER.indexOf(plan);

export function planModules(plan: PlanId): ClinicModule[] {
  return modulesSchema.parse([...BASE, ...EXTRA[plan]]);
}

// Going up only adds, so what root opened by hand stays. Going down leaves
// exactly the new plan's modules among those that depend on the plan.
export function modulesAfterChange(
  current: readonly ClinicModule[],
  from: PlanId,
  to: PlanId,
): ClinicModule[] {
  const kept =
    planRank(to) >= planRank(from)
      ? current
      : current.filter((key) => !EXTRA["ponto-final"].includes(key));
  return modulesSchema.parse([...kept, ...EXTRA[to]]);
}

export function lowestPlanWith(key: ClinicModule): PlanId | null {
  return PLAN_ORDER.find((plan) => planModules(plan).includes(key)) ?? null;
}

// Her last change was down: going up again waits for the next due date, so
// nobody pays the small price and uses the large plan.
export const cameDown = (row: {
  plan: string;
  previousPlan: string | null;
}): boolean =>
  row.previousPlan !== null &&
  planRank(row.previousPlan as PlanId) > planRank(row.plan as PlanId);
