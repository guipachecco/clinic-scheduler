import "server-only";

import { eq } from "drizzle-orm";

import { platformDb } from "@/db/client";
import { zemanaSubscriptions } from "@/db/schema";
import { pricingFor, type PlanId } from "@/app/landing/pricing";
import { logger } from "@/lib/logger";
import {
  AsaasError,
  createSubscription,
  type Fetch,
} from "@/modules/asaas/api";

import { planPriceCents } from "./rules";
import { zemanaApiKey } from "./zemana-asaas";

export function planName(plan: PlanId): string {
  return pricingFor(new Date()).plans.find((p) => p.id === plan)!.name;
}

// Creates the clinic's Asaas subscription if it has none yet. The row stays
// locked during the call, so two callers never create two subscriptions.
// Asaas failing is not fatal: the account works and this runs again later
// (panel, webhook, daily cron).
export async function ensureSubscription(
  clinicId: string,
  fetchImpl: Fetch = fetch,
): Promise<void> {
  await platformDb.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.clinicId, clinicId))
      .for("update");
    if (!row || row.asaasSubscriptionId !== null || !row.nextDueDate) return;
    const plan = row.plan as PlanId;
    try {
      const { id } = await createSubscription(
        zemanaApiKey(),
        {
          customer: row.asaasCustomerId,
          billingType: row.billingType as "PIX" | "CREDIT_CARD",
          valueCents: planPriceCents(plan, row.nextDueDate),
          nextDueDate: row.nextDueDate,
          externalReference: clinicId,
          description: `Zemana — plano ${planName(plan)}`,
        },
        fetchImpl,
      );
      await tx
        .update(zemanaSubscriptions)
        .set({ asaasSubscriptionId: id })
        .where(eq(zemanaSubscriptions.clinicId, clinicId));
    } catch (error) {
      if (!(error instanceof AsaasError)) throw error;
      logger.warn("cobranca: assinatura não criada na Asaas", {
        clinicId,
        status: error.status,
        codes: error.codes,
      });
    }
  });
}
