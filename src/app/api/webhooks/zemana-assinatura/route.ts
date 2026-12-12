import { createHash, timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import {
  handleZemanaPayment,
  handleZemanaSubscriptionGone,
} from "@/modules/billing/subscriptions";

// Notices from Zemana's own Asaas account (sign-up Pix and monthly
// subscription). Only notices carrying our token are read, and only the event
// name and the payment / subscription id are taken from them: the payment is
// fetched again before anything changes.
//
// 200 means "done or nothing to do"; 401 a wrong token; 503 billing is not set
// up here; 500 asks Asaas to try again later.

const ASAAS_ID = /^[A-Za-z0-9_-]{1,64}$/;

// Constant-time comparison; hashing first makes both sides the same length.
function sameToken(given: string | null, expected: string): boolean {
  if (given === null) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export async function POST(request: Request) {
  const token = env.ZEMANA_ASAAS_WEBHOOK_TOKEN;
  if (!token) return new Response("Not configured", { status: 503 });
  if (!sameToken(request.headers.get("asaas-access-token"), token)) {
    return new Response("Invalid token", { status: 401 });
  }

  let body: {
    event?: unknown;
    payment?: { id?: unknown };
    subscription?: { id?: unknown };
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return new Response("Ignored", { status: 200 });
  }
  const event = body.event;
  const paymentId = body.payment?.id;
  const subscriptionId = body.subscription?.id;

  try {
    if (
      typeof event === "string" &&
      event.startsWith("PAYMENT_") &&
      typeof paymentId === "string" &&
      ASAAS_ID.test(paymentId)
    ) {
      const result = await handleZemanaPayment(paymentId);
      logger.info("zemana asaas notification", { event, result });
    } else if (
      (event === "SUBSCRIPTION_DELETED" ||
        event === "SUBSCRIPTION_INACTIVATED") &&
      typeof subscriptionId === "string" &&
      ASAAS_ID.test(subscriptionId)
    ) {
      await handleZemanaSubscriptionGone(subscriptionId);
      logger.info("zemana asaas notification", { event });
    }
    return new Response("OK", { status: 200 });
  } catch (error) {
    logger.error("zemana asaas notification failed", { error });
    return new Response("Retry", { status: 500 });
  }
}
