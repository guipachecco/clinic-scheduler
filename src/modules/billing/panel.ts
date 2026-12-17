import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { after } from "next/server";
import { cache } from "react";

import { inClinic, platformDb } from "@/db/client";
import { zemanaSubscriptions } from "@/db/schema";
import { logger } from "@/lib/logger";
import {
  AsaasError,
  deleteSubscription,
  listSubscriptionPayments,
  type Fetch,
} from "@/modules/asaas/api";
import type { PanelContext } from "@/modules/auth/session";

import { billingStage, pendingChangePaid, type BillingStage } from "./rules";
import { ensureSubscription } from "./subscriptions";
import { zemanaApiKey, zemanaAsaasConfigured } from "./zemana-asaas";

export type PanelSubscription = typeof zemanaSubscriptions.$inferSelect;

export const todaySaoPaulo = () =>
  DateTime.now().setZone("America/Sao_Paulo").toISODate()!;

// The clinic's Zemana subscription (null: none, never blocks) and its stage.
// Root always gets "ok". Never throws: a billing failure must not take the
// panel down, so errors are logged (ids only) and count as "ok". A missing
// Asaas subscription is created after the response, never awaited here.
// Once per request (React cache: layout and page share it).
export const getBilling = cache(
  async (
    ctx: PanelContext,
  ): Promise<{ stage: BillingStage; row: PanelSubscription | null }> => {
    try {
      const row = await readRow(ctx.clinicId);
      if (
        row &&
        row.asaasSubscriptionId === null &&
        row.status !== "cancelled" &&
        zemanaAsaasConfigured()
      ) {
        ensureLater(ctx.clinicId);
      }
      const stage = ctx.isRoot ? "ok" : billingStage(row, todaySaoPaulo());
      return { stage, row };
    } catch (error) {
      logger.warn("cobranca: estágio da assinatura não lido", {
        clinicId: ctx.clinicId,
        error: error instanceof Error ? error.name : "unknown",
      });
      return { stage: "ok", row: null };
    }
  },
);

function ensureLater(clinicId: string) {
  const job = () =>
    ensureSubscription(clinicId).catch((error: unknown) => {
      logger.warn("cobranca: assinatura não garantida pelo painel", {
        clinicId,
        error: error instanceof Error ? error.name : "unknown",
      });
    });
  try {
    after(job);
  } catch {
    // Outside a request (tests, scripts): run it without waiting.
    void job();
  }
}

export async function getBillingStage(
  ctx: PanelContext,
): Promise<BillingStage> {
  return (await getBilling(ctx)).stage;
}

async function readRow(clinicId: string): Promise<PanelSubscription | null> {
  const [row] = await inClinic(clinicId, (tx) =>
    tx.select().from(zemanaSubscriptions),
  );
  return row ?? null;
}

const UNPAID = new Set(["PENDING", "OVERDUE"]);

// The Asaas page of the oldest unpaid charge, or null (none, or Asaas down).
export async function oldestInvoiceUrl(
  row: PanelSubscription,
): Promise<string | null> {
  if (!row.asaasSubscriptionId || !zemanaAsaasConfigured()) return null;
  try {
    const payments = await listSubscriptionPayments(
      zemanaApiKey(),
      row.asaasSubscriptionId,
    );
    const open = payments
      .filter((p) => !p.deleted && UNPAID.has(p.status) && p.invoiceUrl)
      .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
    return open[0]?.invoiceUrl ?? null;
  } catch (error) {
    logger.warn("cobranca: cobranças da assinatura não lidas", {
      clinicId: row.clinicId,
      codes: error instanceof AsaasError ? error.codes : undefined,
    });
    return null;
  }
}

// Deletes the subscription at Asaas (pending charges go with it) and marks it
// cancelled; the panel stays open until paid_through. The Asaas id is kept,
// so nothing creates the subscription again on its own. The row stays locked
// (the same lock as ensureSubscription) until the delete is done, so a
// subscription being created meanwhile is either deleted here or never made.
// A 404 from Asaas counts as deleted (deleteSubscription).
export async function cancelZemanaSubscription(
  clinicId: string,
  fetchImpl: Fetch = fetch,
): Promise<boolean> {
  return platformDb.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.clinicId, clinicId))
      .for("update");
    if (!row || row.status === "cancelled") return false;
    if (row.asaasSubscriptionId) {
      await deleteSubscription(
        zemanaApiKey(),
        row.asaasSubscriptionId,
        fetchImpl,
      );
    }
    await tx
      .update(zemanaSubscriptions)
      .set({
        status: "cancelled",
        // A change already paid still happens on its day.
        ...(pendingChangePaid(row)
          ? {}
          : { pendingPlan: null, planChangeOn: null }),
      })
      .where(eq(zemanaSubscriptions.clinicId, clinicId));
    return true;
  });
}

// Only a cancelled subscription: a new one at Asaas, charged from today or,
// if the old one is still paid, from paid_through. If
// Asaas does not create it, the row goes back to cancelled and this answers
// false.
export async function reactivateZemanaSubscription(
  clinicId: string,
  fetchImpl: Fetch = fetch,
): Promise<boolean> {
  const reopened = await platformDb
    .update(zemanaSubscriptions)
    .set({
      status: "active",
      asaasSubscriptionId: null,
      // Days already paid are not charged again.
      nextDueDate: sql`greatest(${zemanaSubscriptions.paidThrough}, ${todaySaoPaulo()}::date)`,
      overdueSince: null,
    })
    .where(
      and(
        eq(zemanaSubscriptions.clinicId, clinicId),
        eq(zemanaSubscriptions.status, "cancelled"),
      ),
    )
    .returning({ clinicId: zemanaSubscriptions.clinicId });
  if (reopened.length === 0) return false;
  let created = false;
  try {
    await ensureSubscription(clinicId, fetchImpl);
    const [row] = await platformDb
      .select({ id: zemanaSubscriptions.asaasSubscriptionId })
      .from(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.clinicId, clinicId));
    created = Boolean(row?.id);
  } finally {
    if (!created) {
      await platformDb
        .update(zemanaSubscriptions)
        .set({ status: "cancelled" })
        .where(eq(zemanaSubscriptions.clinicId, clinicId));
    }
  }
  return created;
}
