import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import { DateTime } from "luxon";

import type { PlanId } from "@/app/landing/pricing";
import { platformDb, type Tx } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import { clinics, signupDrafts, users, zemanaSubscriptions } from "@/db/schema";
import { logger } from "@/lib/logger";
import {
  AsaasError,
  createCustomer,
  createPixPayment,
  getPayment,
  getPixQrCode,
  refundPayment,
  type Fetch,
} from "@/modules/asaas/api";
import {
  AdminAccountError,
  hashPassword,
  insertAdminTx,
} from "@/modules/auth/admin-accounts";
import { insertClinicTx } from "@/modules/clinics/clinics";
import {
  consumeRateLimit,
  type RateLimit,
} from "@/modules/platform/rate-limit";

import { hashCpfCnpj } from "./cpf-hash";
import { signupSchema, type SignupInput } from "./fields";
import { planModules } from "./plan-modules";
import {
  addOneMonth,
  DRAFT_TTL_HOURS,
  FIRST_MONTH_CENTS,
  withSuffix,
} from "./rules";
import { ensureSubscription } from "./subscriptions";
import { zemanaApiKey } from "./zemana-asaas";

// Self-signup: the form becomes a draft and a R$ 5 Pix on Zemana's Asaas
// account; once paid, the draft becomes clinic + owner + subscription row,
// exactly once (row lock on the draft). A paid draft always ends in an
// account or a refund. Logs carry ids and Asaas codes only.

export const SIGNUP_START_LIMIT: RateLimit = { window: 600, max: 5 };
// The Pix screen asks every 5 s (12 a minute); each ask reads Asaas.
export const SIGNUP_POLL_LIMIT: RateLimit = { window: 60, max: 20 };

export type DraftStatus = (typeof signupDrafts.$inferSelect)["status"];

const ZONE = "America/Sao_Paulo";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
const REFUNDED = new Set([
  "REFUNDED",
  "REFUND_REQUESTED",
  "REFUND_IN_PROGRESS",
]);
// Constraints that mean "this e-mail or CPF/CNPJ already has an account".
const TAKEN_CONSTRAINTS = [
  "users_email_unique",
  "zemana_subscriptions_cpf_cnpj_hash_unique",
  "signup_drafts_paid_cpf_cnpj_idx",
];
const MAX_SLUG_TRIES = 50;

const today = () => DateTime.now().setZone(ZONE);

type StartResult =
  | { ok: true; draftId: string }
  | { ok: false; fieldErrors?: Record<string, string>; formError?: string };

export async function startSignup(
  input: SignupInput,
  ip: string,
  fetchImpl: Fetch = fetch,
): Promise<StartResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, fieldErrors };
  }
  if (!(await consumeRateLimit(`signup:${ip}`, SIGNUP_START_LIMIT))) {
    return {
      ok: false,
      formError: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
    };
  }
  const values = parsed.data;

  const [clinic] = await platformDb
    .select({ id: clinics.id })
    .from(clinics)
    .where(eq(clinics.slug, values.slug))
    .limit(1);
  if (clinic) {
    return {
      ok: false,
      fieldErrors: { slug: "Esse endereço já está em uso. Escolha outro." },
    };
  }

  const [user] = await platformDb
    .select({ role: users.role })
    .from(users)
    .where(eq(users.email, values.email))
    .limit(1);
  if (user) {
    return {
      ok: false,
      fieldErrors: {
        email:
          user.role === "client"
            ? "Esse e-mail já é usado na sua conta de cliente. Use outro e-mail para o seu negócio."
            : "Esse e-mail já tem conta. Entrar?",
      },
    };
  }

  const cpfCnpjHash = hashCpfCnpj(values.cpfCnpj);
  const [usedDraft] = await platformDb
    .select({ id: signupDrafts.id })
    .from(signupDrafts)
    .where(
      and(
        eq(signupDrafts.cpfCnpjHash, cpfCnpjHash),
        inArray(signupDrafts.status, ["paid", "done"]),
      ),
    )
    .limit(1);
  const [usedSub] = await platformDb
    .select({ id: zemanaSubscriptions.clinicId })
    .from(zemanaSubscriptions)
    .where(eq(zemanaSubscriptions.cpfCnpjHash, cpfCnpjHash))
    .limit(1);
  if (usedDraft || usedSub) {
    return {
      ok: false,
      fieldErrors: {
        cpfCnpj: "Esse CPF/CNPJ já usou o primeiro mês por R$ 5.",
      },
    };
  }

  const draftId = randomUUID();
  const externalReference = `signup:${draftId}`;
  let customerId: string;
  let paymentId: string;
  try {
    const apiKey = zemanaApiKey();
    customerId = (
      await createCustomer(
        apiKey,
        { name: values.ownerName, cpfCnpj: values.cpfCnpj, externalReference },
        fetchImpl,
      )
    ).id;
    paymentId = (
      await createPixPayment(
        apiKey,
        {
          customer: customerId,
          valueCents: FIRST_MONTH_CENTS,
          dueDate: today().plus({ days: 1 }).toISODate()!,
          externalReference,
          description: "Zemana — primeiro mês",
        },
        fetchImpl,
      )
    ).id;
  } catch (error) {
    // Timeouts and network errors too: she gets a message, never a silent form.
    logger.warn("cobranca: Pix do cadastro não criado", {
      draftId,
      status: error instanceof AsaasError ? error.status : undefined,
      codes: error instanceof AsaasError ? error.codes : undefined,
      error: error instanceof Error ? error.name : "unknown",
    });
    return {
      ok: false,
      formError:
        "Não foi possível gerar o Pix agora. Tente de novo em alguns minutos.",
    };
  }

  await platformDb.insert(signupDrafts).values({
    id: draftId,
    businessName: values.businessName,
    businessType: values.businessType,
    whatsappPhone: values.whatsappPhone,
    slug: values.slug,
    ownerName: values.ownerName,
    email: values.email,
    passwordHash: await hashPassword(values.password),
    plan: values.plan,
    cpfCnpjHash,
    cpfCnpjLast4: values.cpfCnpj.slice(-4),
    asaasCustomerId: customerId,
    asaasPaymentId: paymentId,
    expiresAt: new Date(Date.now() + DRAFT_TTL_HOURS * 3_600_000),
  });
  return { ok: true, draftId };
}

// What the Pix screen shows. The QR only while the draft is pending and fresh.
export async function getSignupPix(
  draftId: string,
  fetchImpl: Fetch = fetch,
): Promise<{
  status: DraftStatus;
  businessName: string;
  businessType: Draft["businessType"];
  slug: string;
  email: string;
  expiresAt: string;
  pix: { payload: string; encodedImage: string } | null;
} | null> {
  if (!UUID_PATTERN.test(draftId)) return null;
  const [draft] = await platformDb
    .select()
    .from(signupDrafts)
    .where(eq(signupDrafts.id, draftId));
  if (!draft) return null;
  let pix = null;
  if (draft.status === "pending" && draft.expiresAt > new Date()) {
    try {
      const qr = await getPixQrCode(
        zemanaApiKey(),
        draft.asaasPaymentId,
        fetchImpl,
      );
      pix = { payload: qr.payload, encodedImage: qr.encodedImage };
    } catch (error) {
      if (!(error instanceof AsaasError)) throw error;
      logger.warn("cobranca: QR do Pix do cadastro indisponível", {
        draftId,
        codes: error.codes,
      });
    }
  }
  return {
    status: draft.status,
    businessName: draft.businessName,
    businessType: draft.businessType,
    slug: draft.slug,
    email: draft.email,
    expiresAt: draft.expiresAt.toISOString(),
    pix,
  };
}

type Draft = typeof signupDrafts.$inferSelect;

class SlugTaken extends Error {}

// Clinic + owner + subscription row + draft done, in a savepoint per slug try
// so a taken slug (even one taken concurrently) moves on to -2, -3…
// Returns null when the e-mail or the CPF/CNPJ already has an account.
async function createAccount(tx: Tx, draft: Draft): Promise<string | null> {
  const due = addOneMonth(today().toISODate()!);
  for (let n = 1; n <= MAX_SLUG_TRIES; n++) {
    const slug = n === 1 ? draft.slug : withSuffix(draft.slug, n);
    try {
      return await tx.transaction(async (sp) => {
        const clinic = await insertClinicTx(
          sp,
          {
            name: draft.businessName,
            slug,
            businessType: draft.businessType,
            modules: planModules(draft.plan as PlanId),
          },
          { type: "system" },
        );
        if (!clinic.ok) throw new SlugTaken();
        await sp
          .update(clinics)
          .set({ whatsappPhone: draft.whatsappPhone })
          .where(eq(clinics.id, clinic.id));
        await insertAdminTx(sp, {
          clinicId: clinic.id,
          email: draft.email,
          name: draft.ownerName,
          passwordHash: draft.passwordHash,
        });
        await sp.insert(zemanaSubscriptions).values({
          clinicId: clinic.id,
          plan: draft.plan,
          asaasCustomerId: draft.asaasCustomerId,
          status: "active",
          nextDueDate: due,
          paidThrough: due,
          cpfCnpjHash: draft.cpfCnpjHash,
        });
        await sp
          .update(signupDrafts)
          .set({ status: "done", clinicId: clinic.id })
          .where(eq(signupDrafts.id, draft.id));
        return clinic.id;
      });
    } catch (error) {
      if (
        error instanceof SlugTaken ||
        isUniqueViolation(error, "clinics_slug_unique")
      ) {
        continue;
      }
      if (
        error instanceof AdminAccountError ||
        TAKEN_CONSTRAINTS.some((c) => isUniqueViolation(error, c))
      ) {
        return null;
      }
      throw error;
    }
  }
  throw new Error("Nenhum endereço livre para o cadastro.");
}

// Idempotent: the polling screen, the webhook and the cron may all call it.
// Asaas errors reading the payment or refunding are thrown: the draft stays
// as it was and the next call tries again. Once the account exists, "done".
export async function confirmSignup(
  draftId: string,
  fetchImpl: Fetch = fetch,
): Promise<"pending" | "done" | "refunded" | "not_found"> {
  if (!UUID_PATTERN.test(draftId)) return "not_found";
  const apiKey = zemanaApiKey();
  // Read without a lock first, so polling an unpaid Pix never holds a lock
  // or a pooled connection while Asaas answers.
  const [seen] = await platformDb
    .select({
      status: signupDrafts.status,
      asaasPaymentId: signupDrafts.asaasPaymentId,
    })
    .from(signupDrafts)
    .where(eq(signupDrafts.id, draftId));
  if (!seen) return "not_found";
  if (seen.status === "done" || seen.status === "refunded") return seen.status;
  const payment = await getPayment(apiKey, seen.asaasPaymentId, fetchImpl);
  // REFUNDED: a refund that went through before the draft was marked.
  const refunded = REFUNDED.has(payment.status);
  // Expired drafts still count: the money was taken.
  if (!refunded && !PAID.has(payment.status)) return "pending";

  const result = await platformDb.transaction(async (tx) => {
    const [draft] = await tx
      .select()
      .from(signupDrafts)
      .where(eq(signupDrafts.id, draftId))
      .for("update");
    if (!draft) return { outcome: "not_found" as const };
    // Another confirm may have finished while we read Asaas.
    if (draft.status === "done" || draft.status === "refunded") {
      return { outcome: draft.status };
    }
    const markRefunded = () =>
      tx
        .update(signupDrafts)
        .set({ status: "refunded" })
        .where(eq(signupDrafts.id, draftId));

    if (refunded) {
      await markRefunded();
      return { outcome: "refunded" as const };
    }

    const clinicId = await createAccount(tx, draft);
    if (clinicId === null) {
      try {
        await refundPayment(apiKey, draft.asaasPaymentId, fetchImpl);
      } catch (error) {
        logger.error("cobranca: estorno do cadastro falhou", {
          draftId,
          codes: error instanceof AsaasError ? error.codes : [],
        });
        throw error;
      }
      await markRefunded();
      logger.warn("cobranca: cadastro estornado (e-mail ou CPF já com conta)", {
        draftId,
      });
      return { outcome: "refunded" as const };
    }
    return { outcome: "done" as const, clinicId };
  });
  if (result.outcome === "done" && result.clinicId) {
    // The account is committed: a failure here is retried later (panel,
    // webhook, daily cron), never reported as a failed signup.
    try {
      await ensureSubscription(result.clinicId, fetchImpl);
    } catch (error) {
      logger.error("cobranca: assinatura não garantida após o cadastro", {
        draftId,
        clinicId: result.clinicId,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  return result.outcome;
}
