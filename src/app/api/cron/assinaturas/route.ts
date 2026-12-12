import { timingSafeEqual } from "node:crypto";

import { and, eq, isNull, lt, ne } from "drizzle-orm";

import { platformDb } from "@/db/client";
import { signupDrafts, zemanaSubscriptions } from "@/db/schema";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { AsaasError, deletePayment } from "@/modules/asaas/api";
import { confirmSignup } from "@/modules/billing/signup";
import { ensureSubscription } from "@/modules/billing/subscriptions";
import { zemanaApiKey, zemanaAsaasConfigured } from "@/modules/billing/zemana-asaas";

// Daily, by the Vercel cron (vercel.json), with "Authorization: Bearer
// <CRON_SECRET>": creates the Asaas subscriptions that are still missing, and
// closes sign-up drafts past their 24 h (a Pix paid at the last minute still
// becomes an account; an unpaid one is deleted at Asaas and marked expired).
// One item failing never stops the others (the next day tries it again).
// Answers only counts.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "no-store" };

function authorized(header: string | null): boolean {
  const secret = env.CRON_SECRET;
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) {
    return Response.json({ ok: false }, { status: 401, headers: NO_STORE });
  }
  if (!zemanaAsaasConfigured()) {
    return Response.json({ ok: true, skipped: true }, { headers: NO_STORE });
  }
  const run = { subscriptions: 0, confirmed: 0, expired: 0, failed: 0 };
  try {
    const missing = await platformDb
      .select({ clinicId: zemanaSubscriptions.clinicId })
      .from(zemanaSubscriptions)
      .where(
        and(
          isNull(zemanaSubscriptions.asaasSubscriptionId),
          ne(zemanaSubscriptions.status, "cancelled"),
        ),
      );
    for (const { clinicId } of missing) {
      try {
        await ensureSubscription(clinicId);
        run.subscriptions += 1;
      } catch (error) {
        run.failed += 1;
        logger.error("cobranca: cron da assinatura falhou", { clinicId, error });
      }
    }

    const old = await platformDb
      .select({
        id: signupDrafts.id,
        asaasPaymentId: signupDrafts.asaasPaymentId,
      })
      .from(signupDrafts)
      .where(
        and(
          eq(signupDrafts.status, "pending"),
          lt(signupDrafts.expiresAt, new Date()),
        ),
      );
    for (const draft of old) {
      try {
        let gone = false;
        try {
          if ((await confirmSignup(draft.id)) !== "pending") {
            run.confirmed += 1;
            continue;
          }
        } catch (error) {
          // Payment already deleted at Asaas: nothing to wait for or delete.
          if (!(error instanceof AsaasError && error.status === 404)) throw error;
          gone = true;
        }
        // Still unpaid: Asaas refuses to delete a paid one, so a payment that
        // lands now keeps the draft pending and tomorrow turns it into an account.
        if (!gone) await deletePayment(zemanaApiKey(), draft.asaasPaymentId);
        await platformDb
          .update(signupDrafts)
          .set({ status: "expired" })
          .where(
            and(eq(signupDrafts.id, draft.id), eq(signupDrafts.status, "pending")),
          );
        run.expired += 1;
      } catch (error) {
        run.failed += 1;
        logger.error("cobranca: cron do rascunho falhou", {
          draftId: draft.id,
          error,
        });
      }
    }
    logger.info("cobranca: cron diário", run);
    return Response.json({ ok: true, ...run }, { headers: NO_STORE });
  } catch (error) {
    logger.error("cobranca: cron diário falhou", { error });
    return Response.json({ ok: false }, { status: 500, headers: NO_STORE });
  }
}
