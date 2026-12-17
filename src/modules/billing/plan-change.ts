import "server-only";

import { and, eq, isNotNull, lte } from "drizzle-orm";

import type { PlanId } from "@/app/landing/pricing";
import { platformDb, type Tx } from "@/db/client";
import { auditLogs, clinics, zemanaSubscriptions } from "@/db/schema";
import { logger } from "@/lib/logger";
import { updateSubscription, type Fetch } from "@/modules/asaas/api";
import { listActiveProfessionals } from "@/modules/professionals/professionals";

import { todaySaoPaulo, type PanelSubscription } from "./panel";
import {
  cameDown,
  modulesAfterChange,
  planModules,
  planRank,
} from "./plan-modules";
import { billingStage, pendingChangePaid, planPriceCents } from "./rules";
import { zemanaApiKey } from "./zemana-asaas";

// The owner moves between plans. Up: the features open now. Down, or up again
// after coming down: scheduled for the next due date, which already comes with
// the new price, and applied by the daily cron (also on a cancelled
// subscription, where only a change already paid is kept). Nothing is ever deleted.

export type PlanChangeResult =
  | { ok: true; kind: "upgraded" | "scheduled" | "kept"; on: string | null }
  | {
      ok: false;
      reason:
        | "no_subscription"
        | "not_up_to_date"
        | "already_paid"
        | "same_plan"
        | "team";
    };

type Actor = { type: "admin"; userId: string } | { type: "system" };

// The largest plan that stopped counting in the month of `on`: that month's
// message allowance is the larger of it and the current plan.
function previousPlan(row: PanelSubscription, on: string): PlanId {
  const leaving = row.plan as PlanId;
  const kept = row.previousPlan as PlanId | null;
  return kept !== null &&
    row.planChangedOn?.slice(0, 7) === on.slice(0, 7) &&
    planRank(kept) > planRank(leaving)
    ? kept
    : leaving;
}

async function audit(
  tx: Tx,
  row: PanelSubscription,
  actor: Actor,
  after: PlanId,
  on: string | null,
) {
  await tx.insert(auditLogs).values({
    clinicId: row.clinicId,
    actorType: actor.type,
    actorUserId: actor.type === "admin" ? actor.userId : null,
    action: "subscription.plan_changed",
    entityType: "clinic",
    entityId: row.clinicId,
    changes: { before: row.plan, after, on },
  });
}

// The plan and its modules, from `on`; a scheduled change is over.
async function moveTo(tx: Tx, row: PanelSubscription, to: PlanId, on: string) {
  await tx
    .update(zemanaSubscriptions)
    .set({
      plan: to,
      pendingPlan: null,
      planChangeOn: null,
      previousPlan: previousPlan(row, on),
      planChangedOn: on,
    })
    .where(eq(zemanaSubscriptions.clinicId, row.clinicId));
  const [clinic] = await tx
    .select({ modules: clinics.modules })
    .from(clinics)
    .where(eq(clinics.id, row.clinicId))
    // Not "update": that would hold new bookings while Asaas answers.
    .for("no key update");
  await tx
    .update(clinics)
    .set({
      modules: modulesAfterChange(clinic!.modules, row.plan as PlanId, to),
      updatedAt: new Date(),
    })
    .where(eq(clinics.id, row.clinicId));
}

// Asaas errors are thrown and undo everything: its call is the last step
// before the commit. The row stays locked meanwhile, as in ensureSubscription.
export async function changePlan(
  clinicId: string,
  to: PlanId,
  actorUserId: string,
  {
    today = todaySaoPaulo(),
    fetchImpl = fetch,
  }: { today?: string; fetchImpl?: Fetch } = {},
): Promise<PlanChangeResult> {
  const team = await listActiveProfessionals(clinicId);
  return platformDb.transaction(async (tx): Promise<PlanChangeResult> => {
    const [row] = await tx
      .select()
      .from(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.clinicId, clinicId))
      .for("update");
    if (!row) return { ok: false, reason: "no_subscription" };
    const due = row.nextDueDate;
    if (
      row.status === "cancelled" ||
      due === null ||
      billingStage(row, today) !== "ok"
    ) {
      return { ok: false, reason: "not_up_to_date" };
    }
    if (pendingChangePaid(row)) return { ok: false, reason: "already_paid" };
    const from = row.plan as PlanId;
    let result: PlanChangeResult;
    if (to === from) {
      if (row.pendingPlan === null) return { ok: false, reason: "same_plan" };
      await tx
        .update(zemanaSubscriptions)
        .set({ pendingPlan: null, planChangeOn: null })
        .where(eq(zemanaSubscriptions.clinicId, clinicId));
      result = { ok: true, kind: "kept", on: null };
    } else if (planRank(to) > planRank(from) && !cameDown(row)) {
      await moveTo(tx, row, to, today);
      result = { ok: true, kind: "upgraded", on: due };
    } else {
      // Down, or up again after coming down.
      if (team.length > 1 && !planModules(to).includes("team")) {
        return { ok: false, reason: "team" };
      }
      await tx
        .update(zemanaSubscriptions)
        .set({ pendingPlan: to, planChangeOn: due })
        .where(eq(zemanaSubscriptions.clinicId, clinicId));
      result = { ok: true, kind: "scheduled", on: due };
    }
    await audit(
      tx,
      row,
      { type: "admin", userId: actorUserId },
      to,
      result.kind === "upgraded" ? today : result.on,
    );
    if (row.asaasSubscriptionId) {
      await updateSubscription(
        zemanaApiKey(),
        row.asaasSubscriptionId,
        { valueCents: planPriceCents(to, due) },
        fetchImpl,
      );
    }
    return result;
  });
}

// Daily: the scheduled changes whose day came. One transaction per clinic;
// one failing never stops the others (the next day tries it again).
export async function applyDuePlanChanges(
  today: string,
): Promise<{ applied: number; failed: number }> {
  const isDue = and(
    isNotNull(zemanaSubscriptions.pendingPlan),
    lte(zemanaSubscriptions.planChangeOn, today),
  );
  const rows = await platformDb
    .select({ clinicId: zemanaSubscriptions.clinicId })
    .from(zemanaSubscriptions)
    .where(isDue);
  const run = { applied: 0, failed: 0 };
  for (const { clinicId } of rows) {
    try {
      const applied = await platformDb.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(zemanaSubscriptions)
          .where(and(eq(zemanaSubscriptions.clinicId, clinicId), isDue))
          .for("update");
        if (!row) return false;
        const to = row.pendingPlan as PlanId;
        await moveTo(tx, row, to, row.planChangeOn!);
        await audit(tx, row, { type: "system" }, to, row.planChangeOn);
        return true;
      });
      if (applied) run.applied += 1;
    } catch (error) {
      run.failed += 1;
      logger.error("cobranca: descida de plano falhou", { clinicId, error });
    }
  }
  return run;
}
