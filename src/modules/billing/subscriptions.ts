import "server-only";

import { eq, sql } from "drizzle-orm";

import { platformDb } from "@/db/client";
import { zemanaSubscriptions } from "@/db/schema";
import { pricingFor, type PlanId } from "@/app/landing/pricing";
import { logger } from "@/lib/logger";
import {
  AsaasError,
  createSubscription,
  getPayment,
  listCustomerSubscriptions,
  listSubscriptionPayments,
  type Fetch,
} from "@/modules/asaas/api";

import { addOneMonth, planPriceCents } from "./rules";
// Circular with signup.ts (it calls ensureSubscription); both are only used
// inside functions, never at load time.
import { confirmSignup } from "./signup";
import { zemanaApiKey } from "./zemana-asaas";

export function planName(plan: PlanId): string {
  return pricingFor(new Date()).plans.find((p) => p.id === plan)!.name;
}

// Creates the clinic's Asaas subscription if it has none yet. The row stays
// locked during the call, so two callers never create two subscriptions; and
// an active one already at Asaas (created, but the answer or our write was
// lost) is adopted instead of creating a second. Each clinic has its own
// Asaas customer. Asaas failing is not fatal: the account works and this
// runs again later (panel, webhook, daily cron).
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
    // Cancelled: never a new charge (cancel takes this same lock).
    if (
      !row ||
      row.status === "cancelled" ||
      row.asaasSubscriptionId !== null ||
      !row.nextDueDate
    )
      return;
    // A smaller plan already asked for: the next charge is at its price.
    const plan = (row.pendingPlan ?? row.plan) as PlanId;
    try {
      const apiKey = zemanaApiKey();
      const existing = (
        await listCustomerSubscriptions(apiKey, row.asaasCustomerId, fetchImpl)
      ).find((sub) => sub.status === "ACTIVE" && !sub.deleted);
      const { id } =
        existing ??
        (await createSubscription(
          apiKey,
          {
            customer: row.asaasCustomerId,
            billingType: row.billingType as "PIX" | "CREDIT_CARD",
            valueCents: planPriceCents(plan, row.nextDueDate),
            nextDueDate: row.nextDueDate,
            externalReference: clinicId,
            description: `Zemana — plano ${planName(plan)}`,
          },
          fetchImpl,
        ));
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

const PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
const later = (a: string | null, b: string) => (a !== null && a > b ? a : b);

// Asaas's notice is only a nudge: the payment is read again and its current
// status decides, so duplicated or out-of-order notices change nothing (a
// late OVERDUE never undoes a payment). The sign-up Pix goes to
// confirmSignup, which throws on Asaas errors: the webhook then answers 500.
export async function handleZemanaPayment(
  paymentId: string,
  fetchImpl: Fetch = fetch,
): Promise<"ignored" | "signup" | "updated"> {
  let payment;
  try {
    payment = await getPayment(zemanaApiKey(), paymentId, fetchImpl);
  } catch (error) {
    // PAYMENT_DELETED (the cron deletes unpaid sign-up Pix): gone is nothing
    // to do, and answering 500 would make Asaas retry (and pause) forever.
    if (error instanceof AsaasError && error.status === 404) return "ignored";
    throw error;
  }
  if (payment.deleted) return "ignored";
  const draftId = /^signup:(.+)$/.exec(payment.externalReference ?? "")?.[1];
  if (draftId) {
    await confirmSignup(draftId, fetchImpl);
    return "signup";
  }
  // REFUNDED (and any other status) is deliberately ignored: dates only move
  // on a payment received or an overdue one.
  const paid = PAID.has(payment.status);
  if (!payment.subscription || !payment.dueDate) return "ignored";
  if (!paid && payment.status !== "OVERDUE") return "ignored";
  const { subscription, dueDate } = payment;

  const clinicId = await platformDb.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.asaasSubscriptionId, subscription))
      .for("update");
    if (!row) return null;
    const through = addOneMonth(dueDate);
    if (paid) {
      // Money in is kept even for a cancelled subscription (it still covers
      // the period), but only an open one comes back to "active".
      await tx
        .update(zemanaSubscriptions)
        .set(
          row.status === "cancelled"
            ? { paidThrough: later(row.paidThrough, through) }
            : {
                status: "active",
                overdueSince: null,
                paidThrough: later(row.paidThrough, through),
                nextDueDate: later(row.nextDueDate, through),
              },
        )
        .where(eq(zemanaSubscriptions.clinicId, row.clinicId));
    } else if (
      row.status !== "cancelled" &&
      // The read above happened before the lock: a payment that landed since
      // (a newer delivery) already covers this month, so never undo it.
      !(row.paidThrough !== null && row.paidThrough >= through)
    ) {
      await tx
        .update(zemanaSubscriptions)
        .set({ status: "overdue", overdueSince: row.overdueSince ?? dueDate })
        .where(eq(zemanaSubscriptions.clinicId, row.clinicId));
    }
    return row.clinicId;
  });
  if (clinicId === null) return "ignored";
  await ensureSubscription(clinicId, fetchImpl);
  return "updated";
}

// The webhook is the fast path, not the only one: Asaas may pause its queue.
// Applies the received payments that would still move paid_through, through
// the same idempotent handler. Answers how many changed the row.
export async function catchUpZemanaPayments(
  row: { asaasSubscriptionId: string; paidThrough: string | null },
  fetchImpl: Fetch = fetch,
): Promise<number> {
  const payments = await listSubscriptionPayments(
    zemanaApiKey(),
    row.asaasSubscriptionId,
    fetchImpl,
  );
  let updated = 0;
  for (const p of payments) {
    if (p.deleted || !PAID.has(p.status) || !p.dueDate) continue;
    if (row.paidThrough !== null && addOneMonth(p.dueDate) <= row.paidThrough)
      continue;
    if ((await handleZemanaPayment(p.id, fetchImpl)) === "updated") updated++;
  }
  return updated;
}

export async function handleZemanaSubscriptionGone(
  subscriptionId: string,
): Promise<void> {
  await platformDb
    .update(zemanaSubscriptions)
    .set({
      status: "cancelled",
      // As pendingChangePaid: a change already paid still happens on its day.
      pendingPlan: sql`case when ${zemanaSubscriptions.nextDueDate} > ${zemanaSubscriptions.planChangeOn} then ${zemanaSubscriptions.pendingPlan} end`,
      planChangeOn: sql`case when ${zemanaSubscriptions.nextDueDate} > ${zemanaSubscriptions.planChangeOn} then ${zemanaSubscriptions.planChangeOn} end`,
    })
    .where(eq(zemanaSubscriptions.asaasSubscriptionId, subscriptionId));
}
