CREATE TYPE "public"."signup_draft_status" AS ENUM('pending', 'paid', 'done', 'refunded', 'expired');--> statement-breakpoint
CREATE TYPE "public"."zemana_subscription_status" AS ENUM('active', 'overdue', 'cancelled');--> statement-breakpoint
CREATE TABLE "signup_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_name" text NOT NULL,
	"business_type" "business_type" NOT NULL,
	"whatsapp_phone" text NOT NULL,
	"slug" text NOT NULL,
	"owner_name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"plan" text NOT NULL,
	"cpf_cnpj_hash" text NOT NULL,
	"cpf_cnpj_last4" text NOT NULL,
	"asaas_customer_id" text NOT NULL,
	"asaas_payment_id" text NOT NULL,
	"status" "signup_draft_status" DEFAULT 'pending' NOT NULL,
	"clinic_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signup_drafts_asaas_payment_id_unique" UNIQUE("asaas_payment_id"),
	CONSTRAINT "signup_drafts_plan_check" CHECK ("signup_drafts"."plan" in ('virgula', 'ponto', 'ponto-final'))
);
--> statement-breakpoint
CREATE TABLE "zemana_subscriptions" (
	"clinic_id" uuid PRIMARY KEY NOT NULL,
	"plan" text NOT NULL,
	"billing_type" text DEFAULT 'PIX' NOT NULL,
	"asaas_customer_id" text NOT NULL,
	"asaas_subscription_id" text,
	"status" "zemana_subscription_status" DEFAULT 'active' NOT NULL,
	"next_due_date" date,
	"paid_through" date,
	"overdue_since" date,
	"cpf_cnpj_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zemana_subscriptions_asaas_subscription_id_unique" UNIQUE("asaas_subscription_id"),
	CONSTRAINT "zemana_subscriptions_cpf_cnpj_hash_unique" UNIQUE("cpf_cnpj_hash"),
	CONSTRAINT "zemana_subscriptions_plan_check" CHECK ("zemana_subscriptions"."plan" in ('virgula', 'ponto', 'ponto-final')),
	CONSTRAINT "zemana_subscriptions_billing_type_check" CHECK ("zemana_subscriptions"."billing_type" in ('PIX', 'CREDIT_CARD'))
);
--> statement-breakpoint
ALTER TABLE "signup_drafts" ADD CONSTRAINT "signup_drafts_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD CONSTRAINT "zemana_subscriptions_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "signup_drafts_paid_cpf_cnpj_idx" ON "signup_drafts" USING btree ("cpf_cnpj_hash") WHERE "signup_drafts"."status" in ('paid', 'done');--> statement-breakpoint

-- Only app_platform (signup, webhook, cron) touches the drafts: they hold the
-- password hash of someone who has no clinic yet, so app_panel gets nothing.
ALTER TABLE "signup_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON signup_drafts TO app_platform;--> statement-breakpoint
CREATE POLICY signup_drafts_platform ON signup_drafts FOR ALL TO app_platform USING (true) WITH CHECK (true);--> statement-breakpoint

-- app_platform writes the subscription; a clinic's panel only reads its own.
ALTER TABLE "zemana_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON zemana_subscriptions TO app_platform;--> statement-breakpoint
CREATE POLICY zemana_subscriptions_platform ON zemana_subscriptions FOR ALL TO app_platform USING (true) WITH CHECK (true);--> statement-breakpoint
GRANT SELECT ON zemana_subscriptions TO app_panel;--> statement-breakpoint
CREATE POLICY zemana_subscriptions_panel ON zemana_subscriptions FOR SELECT TO app_panel USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);
