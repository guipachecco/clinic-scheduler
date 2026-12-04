CREATE TABLE "user_photos" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"data" "bytea" NOT NULL,
	"byte_size" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_photos_id_unique" UNIQUE("id"),
	CONSTRAINT "user_photos_byte_size_check" CHECK ("user_photos"."byte_size" > 0 and "user_photos"."byte_size" <= 102400)
);
--> statement-breakpoint
ALTER TABLE "user_photos" ADD CONSTRAINT "user_photos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- app_client: her own photo only. app_panel: reads the photo of an account
-- tied to one of its clinic's records, once the owner has confirmed the link
-- (anonymizing a record clears user_id, which also hides the photo).
GRANT SELECT, INSERT, UPDATE, DELETE ON user_photos TO app_client;--> statement-breakpoint
GRANT SELECT ON user_photos TO app_panel;--> statement-breakpoint
ALTER TABLE user_photos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY user_photos_client ON user_photos FOR ALL TO app_client
  USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY user_photos_panel ON user_photos FOR SELECT TO app_panel
  USING (EXISTS (
    SELECT 1 FROM patients p
    WHERE p.user_id = user_photos.user_id
      AND p.clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid
      AND p.pending_link_patient_id IS NULL
  ));
