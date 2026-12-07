-- Session notes ("Evolução", entrega B of the clinical record) and their
-- addenda. Panel only, like the anamneses: clients, auth and platform never
-- reach them. A completed note and every addendum are locked by triggers.
CREATE TABLE "clinical_note_addenda" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_note_addenda_body_check" CHECK (char_length("clinical_note_addenda"."body") between 1 and 4000)
);
--> statement-breakpoint
CREATE TABLE "clinical_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"appointment_id" uuid,
	"professional_id" uuid NOT NULL,
	"professional_name" text NOT NULL,
	"professional_registration" text,
	"performed_on" date NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"procedure" text DEFAULT '' NOT NULL,
	"complication" text DEFAULT '' NOT NULL,
	"guidance" text DEFAULT '' NOT NULL,
	"next_steps" text DEFAULT '' NOT NULL,
	"products" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"completed_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_notes_clinic_id_id_unique" UNIQUE("clinic_id","id"),
	CONSTRAINT "clinical_notes_status_check" CHECK ("clinical_notes"."status" in ('draft', 'completed')
        and ("clinical_notes"."status" = 'completed') = ("clinical_notes"."completed_at" is not null)),
	CONSTRAINT "clinical_notes_professional_check" CHECK (char_length("clinical_notes"."professional_name") between 1 and 60
        and ("clinical_notes"."professional_registration" is null or char_length("clinical_notes"."professional_registration") <= 40)),
	CONSTRAINT "clinical_notes_texts_check" CHECK (char_length("clinical_notes"."procedure") <= 4000 and char_length("clinical_notes"."complication") <= 4000
        and char_length("clinical_notes"."guidance") <= 4000 and char_length("clinical_notes"."next_steps") <= 4000),
	CONSTRAINT "clinical_notes_products_check" CHECK (jsonb_typeof("clinical_notes"."products") = 'array' and jsonb_array_length("clinical_notes"."products") <= 30
        and pg_column_size("clinical_notes"."products") <= 50000)
);
--> statement-breakpoint
ALTER TABLE "clinical_note_addenda" ADD CONSTRAINT "clinical_note_addenda_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_note_addenda" ADD CONSTRAINT "clinical_note_addenda_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_note_addenda" ADD CONSTRAINT "clinical_note_addenda_note_fk" FOREIGN KEY ("clinic_id","note_id") REFERENCES "public"."clinical_notes"("clinic_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "public"."patients"("clinic_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_appointment_fk" FOREIGN KEY ("clinic_id","appointment_id") REFERENCES "public"."appointments"("clinic_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_professional_fk" FOREIGN KEY ("clinic_id","professional_id") REFERENCES "public"."professionals"("clinic_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clinical_note_addenda_note_idx" ON "clinical_note_addenda" USING btree ("note_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "clinical_notes_appointment_idx" ON "clinical_notes" USING btree ("appointment_id") WHERE "clinical_notes"."appointment_id" is not null;--> statement-breakpoint
CREATE INDEX "clinical_notes_patient_idx" ON "clinical_notes" USING btree ("clinic_id","patient_id","performed_on" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "clinical_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "clinical_note_addenda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON clinical_notes TO app_panel;--> statement-breakpoint
-- An addendum is only ever added.
GRANT SELECT, INSERT ON clinical_note_addenda TO app_panel;--> statement-breakpoint
CREATE POLICY clinical_notes_panel ON clinical_notes FOR ALL TO app_panel
  USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid)
  WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY clinical_note_addenda_panel ON clinical_note_addenda FOR ALL TO app_panel
  USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid)
  WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);--> statement-breakpoint

-- A completed note never changes nor goes away. It may follow its patient when
-- two records become one ("É a mesma"), and the accounts that wrote it may be
-- deleted (ON DELETE SET NULL).
CREATE FUNCTION clinical_notes_locked() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status <> 'completed' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE'
    AND to_jsonb(NEW) - '{patient_id,updated_at,created_by_user_id,updated_by_user_id}'::text[]
      = to_jsonb(OLD) - '{patient_id,updated_at,created_by_user_id,updated_by_user_id}'::text[]
    AND (NEW.created_by_user_id IS NULL OR NEW.created_by_user_id IS NOT DISTINCT FROM OLD.created_by_user_id)
    AND (NEW.updated_by_user_id IS NULL OR NEW.updated_by_user_id IS NOT DISTINCT FROM OLD.updated_by_user_id)
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'evolução concluída' USING ERRCODE = '23514', CONSTRAINT = 'clinical_notes_locked';
END
$$;--> statement-breakpoint
CREATE TRIGGER clinical_notes_locked BEFORE UPDATE OR DELETE ON clinical_notes
  FOR EACH ROW EXECUTE FUNCTION clinical_notes_locked();--> statement-breakpoint

-- An addendum never changes nor goes away; only its author account may be
-- deleted.
CREATE FUNCTION clinical_note_addenda_locked() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND to_jsonb(NEW) - 'created_by_user_id' = to_jsonb(OLD) - 'created_by_user_id'
    AND NEW.created_by_user_id IS NULL
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'adendo não muda' USING ERRCODE = '23514', CONSTRAINT = 'clinical_note_addenda_locked';
END
$$;--> statement-breakpoint
CREATE TRIGGER clinical_note_addenda_locked BEFORE UPDATE OR DELETE ON clinical_note_addenda
  FOR EACH ROW EXECUTE FUNCTION clinical_note_addenda_locked();--> statement-breakpoint

-- A draft is corrected by editing it: an addendum goes only on a completed
-- note. The note is locked (share) so it cannot go back meanwhile.
CREATE FUNCTION clinical_note_addenda_completed() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM 1 FROM clinical_notes
  WHERE clinic_id = NEW.clinic_id AND id = NEW.note_id AND status = 'completed'
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'evolução não concluída' USING ERRCODE = '23514', CONSTRAINT = 'clinical_note_addenda_completed';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER clinical_note_addenda_completed BEFORE INSERT ON clinical_note_addenda
  FOR EACH ROW EXECUTE FUNCTION clinical_note_addenda_completed();--> statement-breakpoint

-- How the clinical record is used, now with the notes: counts only.
DROP FUNCTION platform_clinical_usage();--> statement-breakpoint
CREATE FUNCTION platform_clinical_usage()
RETURNS TABLE (clinic_id uuid, links_sent integer, links_answered integer, links_locked integer, to_review integer, notes_completed integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  SELECT c.id,
    (SELECT count(*)::int FROM clinical_links l WHERE l.clinic_id = c.id AND l.created_at >= now() - interval '30 days'),
    (SELECT count(*)::int FROM clinical_links l WHERE l.clinic_id = c.id AND l.created_at >= now() - interval '30 days' AND l.used_at IS NOT NULL),
    (SELECT count(*)::int FROM clinical_links l WHERE l.clinic_id = c.id AND l.created_at >= now() - interval '30 days' AND l.attempts >= 5),
    (SELECT count(*)::int FROM anamneses a WHERE a.clinic_id = c.id AND a.status::text = 'to_review'),
    (SELECT count(*)::int FROM clinical_notes n WHERE n.clinic_id = c.id AND n.completed_at >= now() - interval '30 days')
  FROM clinics c;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_clinical_usage() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION platform_clinical_usage() TO app_platform;
