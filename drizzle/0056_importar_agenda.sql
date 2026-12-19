CREATE TABLE "agenda_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undo_until" timestamp with time zone NOT NULL,
	"undone_at" timestamp with time zone,
	"imported_count" integer DEFAULT 0 NOT NULL,
	"new_patients_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "agenda_imports_clinic_id_id_unique" UNIQUE("clinic_id","id")
);
--> statement-breakpoint
ALTER TABLE "patients" DROP CONSTRAINT "patients_identity_check";--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "import_uid" text;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "import_id" uuid;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "import_id" uuid;--> statement-breakpoint
ALTER TABLE "agenda_imports" ADD CONSTRAINT "agenda_imports_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_imports" ADD CONSTRAINT "agenda_imports_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agenda_imports_clinic_created_at_idx" ON "agenda_imports" USING btree ("clinic_id","created_at");--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_import_fk" FOREIGN KEY ("clinic_id","import_id") REFERENCES "public"."agenda_imports"("clinic_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_import_fk" FOREIGN KEY ("clinic_id","import_id") REFERENCES "public"."agenda_imports"("clinic_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appointments_import_uid_idx" ON "appointments" USING btree ("clinic_id","import_uid") WHERE "appointments"."import_uid" is not null;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_identity_check" CHECK ("patients"."anonymized_at" is not null or "patients"."name_normalized" is not null);--> statement-breakpoint

-- The panel reads, creates and undoes (undone_at) its own clinic's imports;
-- it never deletes them: imported rows keep pointing at them.
ALTER TABLE "agenda_imports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON agenda_imports TO app_panel;--> statement-breakpoint
CREATE POLICY agenda_imports_panel ON agenda_imports FOR ALL TO app_panel
  USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid)
  WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);--> statement-breakpoint

-- As in migration 0013, plus: when no patient has her phone, a phone-less
-- patient of the clinic (an imported calendar) with the same normalized name,
-- no account and not anonymized is matched instead, the oldest first.
CREATE OR REPLACE FUNCTION register_client_patient(p_clinic uuid, p_user uuid, p_name text, p_phone text, p_email text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  -- Same result as normalizeName (src/modules/patients/fields.ts):
  -- no accents, lowercase, single inner spaces.
  v_normalized text := btrim(regexp_replace(lower(regexp_replace(normalize(v_name, NFD), '[̀-ͯ]', '', 'g')), '\s+', ' ', 'g'));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_match uuid;
  v_id uuid;
  v_constraint text;
BEGIN
  IF char_length(v_name) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Nome inválido' USING ERRCODE = '22023';
  END IF;
  IF p_phone IS NULL OR p_phone !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Telefone inválido' USING ERRCODE = '22023';
  END IF;
  IF v_email IS NOT NULL
     AND (char_length(v_email) > 254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$') THEN
    RAISE EXCEPTION 'E-mail inválido' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM clinics c WHERE c.id = p_clinic AND c.is_active) THEN
    RAISE EXCEPTION 'Clínica inválida' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user AND u.role::text = 'client') THEN
    RAISE EXCEPTION 'Conta inválida' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM patients p WHERE p.clinic_id = p_clinic AND p.user_id = p_user) THEN
    RAISE EXCEPTION 'Cadastro já existe nesta clínica' USING ERRCODE = 'P0001';
  END IF;

  SELECT p.id INTO v_match
  FROM patients p
  WHERE p.clinic_id = p_clinic
    AND p.phone = p_phone
    AND p.anonymized_at IS NULL
    AND p.pending_link_patient_id IS NULL
  ORDER BY (p.user_id IS NOT NULL), p.created_at, p.id
  LIMIT 1;

  IF v_match IS NULL THEN
    SELECT p.id INTO v_match
    FROM patients p
    WHERE p.clinic_id = p_clinic
      AND p.phone IS NULL
      AND p.user_id IS NULL
      AND p.name_normalized = v_normalized
      AND p.anonymized_at IS NULL
      AND p.pending_link_patient_id IS NULL
    ORDER BY p.created_at, p.id
    LIMIT 1;
  END IF;

  BEGIN
    INSERT INTO patients (clinic_id, user_id, name, name_normalized, phone, email, pending_link_patient_id)
    VALUES (p_clinic, p_user, v_name, v_normalized, p_phone, v_email, v_match)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint = 'patients_user_id_idx' THEN
      RAISE EXCEPTION 'Cadastro já existe nesta clínica' USING ERRCODE = 'P0001';
    END IF;
    RAISE;
  END;
  RETURN v_id;
END
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION register_client_patient(uuid, uuid, text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION register_client_patient(uuid, uuid, text, text, text) TO app_client;
