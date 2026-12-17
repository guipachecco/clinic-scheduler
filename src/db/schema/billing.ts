import { sql } from "drizzle-orm";
import {
  check,
  date,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, updatedAt } from "./columns";
import { businessType, clinics } from "./clinic";

// Zemana's own billing (migration 0054): the owner signs up, pays R$ 5 by Pix,
// then a monthly Asaas subscription. The full CPF/CNPJ is never stored: only
// its HMAC and the last 4 digits. Only app_platform reaches signup_drafts;
// app_panel may read its own clinic's subscription row.

export const signupDraftStatus = pgEnum("signup_draft_status", [
  "pending",
  "paid",
  "done",
  "refunded",
  "expired",
]);

export const zemanaSubscriptionStatus = pgEnum("zemana_subscription_status", [
  "active",
  "overdue",
  "cancelled",
]);

export const signupDrafts = pgTable(
  "signup_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessName: text("business_name").notNull(),
    businessType: businessType("business_type").notNull(),
    whatsappPhone: text("whatsapp_phone").notNull(),
    slug: text("slug").notNull(),
    ownerName: text("owner_name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    plan: text("plan").notNull(),
    cpfCnpjHash: text("cpf_cnpj_hash").notNull(),
    cpfCnpjLast4: text("cpf_cnpj_last4").notNull(),
    asaasCustomerId: text("asaas_customer_id").notNull(),
    asaasPaymentId: text("asaas_payment_id").notNull().unique(),
    status: signupDraftStatus("status").notNull().default("pending"),
    clinicId: uuid("clinic_id").references(() => clinics.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "signup_drafts_plan_check",
      sql`${t.plan} in ('virgula', 'ponto', 'ponto-final')`,
    ),
    // Once per CPF/CNPJ: a paid or finished signup blocks a second one.
    uniqueIndex("signup_drafts_paid_cpf_cnpj_idx")
      .on(t.cpfCnpjHash)
      .where(sql`${t.status} in ('paid', 'done')`),
  ],
);

export const zemanaSubscriptions = pgTable(
  "zemana_subscriptions",
  {
    clinicId: uuid("clinic_id")
      .primaryKey()
      .references(() => clinics.id, { onDelete: "restrict" }),
    plan: text("plan").notNull(),
    billingType: text("billing_type").notNull().default("PIX"),
    asaasCustomerId: text("asaas_customer_id").notNull(),
    asaasSubscriptionId: text("asaas_subscription_id").unique(),
    status: zemanaSubscriptionStatus("status").notNull().default("active"),
    nextDueDate: date("next_due_date"),
    paidThrough: date("paid_through"),
    overdueSince: date("overdue_since"),
    // A smaller plan already asked for, applied on that day (migration 0055).
    pendingPlan: text("pending_plan"),
    planChangeOn: date("plan_change_on"),
    // The largest plan that stopped counting in the month of the last change:
    // that month's message allowance is the larger of the two.
    previousPlan: text("previous_plan"),
    planChangedOn: date("plan_changed_on"),
    cpfCnpjHash: text("cpf_cnpj_hash").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "zemana_subscriptions_plan_check",
      sql`${t.plan} in ('virgula', 'ponto', 'ponto-final')`,
    ),
    check(
      "zemana_subscriptions_pending_plan_check",
      sql`${t.pendingPlan} in ('virgula', 'ponto', 'ponto-final')`,
    ),
    check(
      "zemana_subscriptions_previous_plan_check",
      sql`${t.previousPlan} in ('virgula', 'ponto', 'ponto-final')`,
    ),
    check(
      "zemana_subscriptions_pending_pair_check",
      sql`(${t.pendingPlan} is null) = (${t.planChangeOn} is null)`,
    ),
    check(
      "zemana_subscriptions_previous_pair_check",
      sql`(${t.previousPlan} is null) = (${t.planChangedOn} is null)`,
    ),
    check(
      "zemana_subscriptions_billing_type_check",
      sql`${t.billingType} in ('PIX', 'CREDIT_CARD')`,
    ),
  ],
);
