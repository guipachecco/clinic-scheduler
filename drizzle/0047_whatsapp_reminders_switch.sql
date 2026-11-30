-- The owner's switch for the WhatsApp reminder of the whole clinic. On by
-- default, so nothing changes for clinics until she turns it off.
ALTER TABLE "clinics" ADD COLUMN "whatsapp_reminders_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
GRANT UPDATE (whatsapp_reminders_enabled) ON clinics TO app_panel;--> statement-breakpoint
GRANT SELECT (whatsapp_reminders_enabled) ON clinics TO app_client;
