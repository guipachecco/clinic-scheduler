-- Anamnesis by specialty, answered by the patient through a secret link.
-- The module "clinical" starts off for every clinic. The new enum values are
-- only named inside plpgsql bodies: PostgreSQL refuses them in an index, CHECK
-- or SQL function of the transaction that adds them.
ALTER TYPE "public"."anamnesis_status" ADD VALUE 'awaiting_patient';--> statement-breakpoint
ALTER TYPE "public"."anamnesis_status" ADD VALUE 'to_review';--> statement-breakpoint
CREATE TABLE "clinical_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"anamnesis_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"session_hash" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"used_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_links_code_hash_unique" UNIQUE("code_hash"),
	CONSTRAINT "clinical_links_session_hash_unique" UNIQUE("session_hash"),
	CONSTRAINT "clinical_links_attempts_check" CHECK ("clinical_links"."attempts" between 0 and 5)
);
--> statement-breakpoint
ALTER TABLE "clinics" DROP CONSTRAINT "clinics_modules_check";--> statement-breakpoint
ALTER TABLE "anamneses" ADD COLUMN "patient_answers" jsonb;--> statement-breakpoint
ALTER TABLE "anamneses" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "anamneses" ADD CONSTRAINT "anamneses_clinic_id_id_unique" UNIQUE("clinic_id","id");--> statement-breakpoint
ALTER TABLE "clinical_links" ADD CONSTRAINT "clinical_links_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_links" ADD CONSTRAINT "clinical_links_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_links" ADD CONSTRAINT "clinical_links_anamnesis_fk" FOREIGN KEY ("clinic_id","anamnesis_id") REFERENCES "public"."anamneses"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clinical_links_clinic_created_idx" ON "clinical_links" USING btree ("clinic_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "clinical_links_active_idx" ON "clinical_links" USING btree ("anamnesis_id") WHERE "clinical_links"."used_at" is null and "clinical_links"."cancelled_at" is null;--> statement-breakpoint
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_modules_check" CHECK ("clinics"."modules" <@ ARRAY['products', 'finance', 'online_booking', 'loyalty', 'anamnesis', 'reviews', 'clinical']::text[]);--> statement-breakpoint
ALTER TABLE "anamneses" ADD CONSTRAINT "anamneses_patient_answers_size_check" CHECK ("anamneses"."patient_answers" is null or pg_column_size("anamneses"."patient_answers") <= 200000);--> statement-breakpoint

ALTER TABLE "clinical_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON clinical_links TO app_panel;--> statement-breakpoint
CREATE POLICY clinical_links_panel ON clinical_links FOR ALL TO app_panel
  USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid)
  WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);--> statement-breakpoint

-- A completed anamnesis of a clinical template never changes nor goes away.
-- It may follow its patient when two records become one ("É a mesma"), and
-- the accounts that wrote it may be deleted (ON DELETE SET NULL).
CREATE FUNCTION anamneses_locked() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.template = 'integrativa-ads-v1' OR OLD.status::text <> 'completed' THEN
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
  RAISE EXCEPTION 'anamnese concluída' USING ERRCODE = '23514', CONSTRAINT = 'anamneses_locked';
END
$$;--> statement-breakpoint
CREATE TRIGGER anamneses_locked BEFORE UPDATE OR DELETE ON anamneses
  FOR EACH ROW EXECUTE FUNCTION anamneses_locked();--> statement-breakpoint

-- The link that may be answered now, by its code or by its session, or null.
-- Locks the patient, the anamnesis and the link, in that order (the same as
-- the panel), and checks everything after the locks. Never granted: only the
-- functions below call it.
CREATE FUNCTION clinical_link_open(p_slug text, p_code_hash text, p_session_hash text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_link uuid;
  v_anamnesis uuid;
  v_patient uuid;
BEGIN
  SELECT l.id, a.id, a.patient_id INTO v_link, v_anamnesis, v_patient
  FROM clinical_links l
  JOIN anamneses a ON a.clinic_id = l.clinic_id AND a.id = l.anamnesis_id
  JOIN clinics c ON c.id = l.clinic_id
  WHERE c.slug = p_slug
    AND (l.code_hash = p_code_hash OR l.session_hash = p_session_hash);
  IF v_link IS NULL THEN RETURN NULL; END IF;

  PERFORM 1 FROM patients WHERE id = v_patient FOR SHARE;
  PERFORM 1 FROM anamneses WHERE id = v_anamnesis FOR UPDATE;
  PERFORM 1 FROM clinical_links WHERE id = v_link FOR UPDATE;

  PERFORM 1
  FROM clinical_links l
  JOIN anamneses a ON a.clinic_id = l.clinic_id AND a.id = l.anamnesis_id
  JOIN patients p ON p.clinic_id = a.clinic_id AND p.id = a.patient_id
  JOIN clinics c ON c.id = l.clinic_id
  WHERE l.id = v_link
    AND a.patient_id = v_patient
    AND c.is_active AND 'clinical' = ANY(c.modules)
    AND l.used_at IS NULL AND l.cancelled_at IS NULL
    AND l.expires_at > now() AND l.attempts < 5
    AND a.status::text = 'awaiting_patient'
    AND p.anonymized_at IS NULL AND p.pending_link_patient_id IS NULL
    AND p.birth_date IS NOT NULL
    AND (p_session_hash IS NULL
      OR (l.session_hash = p_session_hash AND l.verified_at > now() - interval '2 hours'));
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN v_link;
END
$$;--> statement-breakpoint

-- The right birth date opens a session, which ends the previous one.
CREATE FUNCTION clinical_link_verify(p_slug text, p_code_hash text, p_birth date, p_session_hash text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_link uuid := clinical_link_open(p_slug, p_code_hash, NULL);
BEGIN
  IF v_link IS NULL THEN RETURN 'gone'; END IF;
  PERFORM 1
  FROM clinical_links l
  JOIN anamneses a ON a.clinic_id = l.clinic_id AND a.id = l.anamnesis_id
  JOIN patients p ON p.clinic_id = a.clinic_id AND p.id = a.patient_id
  WHERE l.id = v_link AND p.birth_date = p_birth;
  IF NOT FOUND THEN
    UPDATE clinical_links SET attempts = attempts + 1 WHERE id = v_link;
    RETURN 'wrong';
  END IF;
  UPDATE clinical_links SET session_hash = p_session_hash, verified_at = now() WHERE id = v_link;
  RETURN 'ok';
END
$$;--> statement-breakpoint

CREATE FUNCTION clinical_link_read(p_slug text, p_session_hash text)
RETURNS TABLE (template text, answers jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_link uuid := clinical_link_open(p_slug, NULL, p_session_hash);
BEGIN
  RETURN QUERY
  SELECT a.template, a.answers
  FROM clinical_links l
  JOIN anamneses a ON a.clinic_id = l.clinic_id AND a.id = l.anamnesis_id
  WHERE l.id = v_link;
END
$$;--> statement-breakpoint

-- The app validates the answers against the template before calling. Sending
-- again what was already sent answers "submitted" and writes nothing.
CREATE FUNCTION clinical_link_save(p_slug text, p_session_hash text, p_answers jsonb, p_submit boolean)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_link uuid := clinical_link_open(p_slug, NULL, p_session_hash);
  v_anamnesis uuid;
  v_clinic uuid;
  v_patient uuid;
BEGIN
  IF v_link IS NULL THEN
    IF p_submit THEN
      PERFORM 1 FROM clinical_links l JOIN clinics c ON c.id = l.clinic_id
      WHERE c.slug = p_slug AND l.session_hash = p_session_hash
        AND l.used_at IS NOT NULL AND l.cancelled_at IS NULL
        AND l.verified_at > now() - interval '2 hours';
      IF FOUND THEN RETURN 'submitted'; END IF;
    END IF;
    RETURN 'gone';
  END IF;

  SELECT a.id, a.clinic_id, a.patient_id INTO v_anamnesis, v_clinic, v_patient
  FROM clinical_links l
  JOIN anamneses a ON a.clinic_id = l.clinic_id AND a.id = l.anamnesis_id
  WHERE l.id = v_link;

  IF NOT p_submit THEN
    UPDATE anamneses SET answers = p_answers, updated_at = clock_timestamp()
    WHERE id = v_anamnesis;
    RETURN 'saved';
  END IF;

  UPDATE anamneses
  SET answers = p_answers, patient_answers = p_answers, submitted_at = now(),
      status = 'to_review', updated_at = clock_timestamp(),
      -- The day she answered, in the panel's time zone (todayInClinic).
      taken_on = (now() AT TIME ZONE 'America/Sao_Paulo')::date
  WHERE id = v_anamnesis;
  UPDATE clinical_links SET used_at = now() WHERE id = v_link;
  INSERT INTO audit_logs (clinic_id, actor_type, action, entity_type, entity_id, changes)
  VALUES (v_clinic, 'system', 'anamnesis.submitted', 'anamnesis', v_anamnesis,
    jsonb_build_object('patientId', v_patient));
  RETURN 'submitted';
END
$$;--> statement-breakpoint

-- How the clinical record is used: counts only, like platform_clinic_usage().
CREATE FUNCTION platform_clinical_usage()
RETURNS TABLE (clinic_id uuid, links_sent integer, links_answered integer, links_locked integer, to_review integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  SELECT c.id,
    (SELECT count(*)::int FROM clinical_links l WHERE l.clinic_id = c.id AND l.created_at >= now() - interval '30 days'),
    (SELECT count(*)::int FROM clinical_links l WHERE l.clinic_id = c.id AND l.created_at >= now() - interval '30 days' AND l.used_at IS NOT NULL),
    (SELECT count(*)::int FROM clinical_links l WHERE l.clinic_id = c.id AND l.created_at >= now() - interval '30 days' AND l.attempts >= 5),
    (SELECT count(*)::int FROM anamneses a WHERE a.clinic_id = c.id AND a.status::text = 'to_review')
  FROM clinics c;
END
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION clinical_link_open(text, text, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION clinical_link_verify(text, text, date, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION clinical_link_read(text, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION clinical_link_save(text, text, jsonb, boolean) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_clinical_usage() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION clinical_link_verify(text, text, date, text) TO app_client;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION clinical_link_read(text, text) TO app_client;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION clinical_link_save(text, text, jsonb, boolean) TO app_client;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION platform_clinical_usage() TO app_platform;
