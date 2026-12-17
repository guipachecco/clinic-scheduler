ALTER TABLE "clinics" DROP CONSTRAINT "clinics_modules_check";--> statement-breakpoint
ALTER TABLE "clinics" ALTER COLUMN "modules" SET DEFAULT '{products,finance,online_booking,loyalty,anamnesis,reviews,sales,team}';--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD COLUMN "pending_plan" text;--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD COLUMN "plan_change_on" date;--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD COLUMN "previous_plan" text;--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD COLUMN "plan_changed_on" date;--> statement-breakpoint
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_modules_check" CHECK ("clinics"."modules" <@ ARRAY['products', 'finance', 'online_booking', 'loyalty', 'anamnesis', 'reviews', 'sales', 'team', 'clinical']::text[]);--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD CONSTRAINT "zemana_subscriptions_pending_plan_check" CHECK ("zemana_subscriptions"."pending_plan" in ('virgula', 'ponto', 'ponto-final'));--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD CONSTRAINT "zemana_subscriptions_previous_plan_check" CHECK ("zemana_subscriptions"."previous_plan" in ('virgula', 'ponto', 'ponto-final'));--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD CONSTRAINT "zemana_subscriptions_pending_pair_check" CHECK (("zemana_subscriptions"."pending_plan" is null) = ("zemana_subscriptions"."plan_change_on" is null));--> statement-breakpoint
ALTER TABLE "zemana_subscriptions" ADD CONSTRAINT "zemana_subscriptions_previous_pair_check" CHECK (("zemana_subscriptions"."previous_plan" is null) = ("zemana_subscriptions"."plan_changed_on" is null));--> statement-breakpoint

-- Until now "finance" included quotes and packages, and any clinic could have
-- a team: every existing clinic keeps both.
UPDATE "clinics" SET "modules" = array_append("modules", 'sales')
  WHERE 'finance' = ANY("modules") AND NOT 'sales' = ANY("modules");--> statement-breakpoint
UPDATE "clinics" SET "modules" = array_append("modules", 'team')
  WHERE NOT 'team' = ANY("modules");
