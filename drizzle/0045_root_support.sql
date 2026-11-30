-- Root support (migration 0045): announcements to every panel, correction
-- tickets from clinics ("Chamados"), and root reading its own audit trail.
ALTER TYPE "public"."audit_actor_type" ADD VALUE 'root';--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"tone" text DEFAULT 'info' NOT NULL,
	"ends_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcements_tone_check" CHECK ("announcements"."tone" in ('info', 'warning'))
);
--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"created_by_user_id" uuid,
	"author_name" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"place" text,
	"status" text DEFAULT 'open' NOT NULL,
	"reply" text,
	"replied_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_tickets_kind_check" CHECK ("support_tickets"."kind" in ('bug', 'question', 'idea')),
	CONSTRAINT "support_tickets_status_check" CHECK ("support_tickets"."status" in ('open', 'doing', 'done'))
);
--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_tickets_clinic_created_idx" ON "support_tickets" USING btree ("clinic_id","created_at");--> statement-breakpoint
CREATE INDEX "support_tickets_status_idx" ON "support_tickets" USING btree ("status","created_at");--> statement-breakpoint
-- Root's own actions in audit_logs, and root may now read them ("Registro").
GRANT SELECT ON audit_logs TO app_platform;--> statement-breakpoint
-- Notices: root writes them, every panel reads them.
ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON announcements TO app_platform;--> statement-breakpoint
GRANT SELECT ON announcements TO app_panel;--> statement-breakpoint
CREATE POLICY announcements_platform ON announcements FOR ALL TO app_platform USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY announcements_panel ON announcements FOR SELECT TO app_panel USING (true);--> statement-breakpoint
-- Tickets: a clinic's team opens and reads its own; root reads all and
-- answers (status and reply only).
ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT ON support_tickets TO app_panel;--> statement-breakpoint
CREATE POLICY support_tickets_panel ON support_tickets FOR ALL TO app_panel
  USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid)
  WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT ON support_tickets TO app_platform;--> statement-breakpoint
GRANT UPDATE (status, reply, replied_at, updated_at) ON support_tickets TO app_platform;--> statement-breakpoint
CREATE POLICY support_tickets_platform ON support_tickets FOR ALL TO app_platform USING (true) WITH CHECK (true);
