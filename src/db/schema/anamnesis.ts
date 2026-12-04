import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { Answers } from "@/modules/anamnesis/fields";

import { users } from "./auth";
import { clinics, patients } from "./clinic";
import { createdAt, updatedAt } from "./columns";

export const anamnesisStatus = pgEnum("anamnesis_status", [
  "in_progress",
  "completed",
  // The clinical templates (migration 0048): sent to the patient by link, and
  // answered by her.
  "awaiting_patient",
  "to_review",
]);

// A patient's health questionnaire, filled in by the clinic's panel. Several
// per patient (one per visit date). The answers are free-form and validated by
// the template in the app; the database only caps their size. Clients never
// reach this table: the patient answers a link through the definer functions
// of migration 0048. A completed anamnesis of a clinical template is locked by
// the trigger anamneses_locked.
export const anamneses = pgTable(
  "anamneses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "restrict" }),
    patientId: uuid("patient_id").notNull(),
    template: text("template").notNull(),
    takenOn: date("taken_on", { mode: "string" }).notNull(),
    status: anamnesisStatus("status").notNull().default("in_progress"),
    answers: jsonb("answers").$type<Answers>().notNull().default({}),
    // What the patient sent through the link, kept as it came.
    patientAnswers: jsonb("patient_answers").$type<Answers>(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "anamneses_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("restrict"),
    unique("anamneses_clinic_id_id_unique").on(t.clinicId, t.id),
    index("anamneses_patient_idx").on(
      t.clinicId,
      t.patientId,
      t.takenOn.desc(),
    ),
    check(
      "anamneses_answers_size_check",
      sql`pg_column_size(${t.answers}) <= 200000`,
    ),
    check(
      "anamneses_patient_answers_size_check",
      sql`${t.patientAnswers} is null or pg_column_size(${t.patientAnswers}) <= 200000`,
    ),
  ],
);

// The secret link a patient answers an anamnesis by. Only hashes are stored.
// One active link per anamnesis; it dies once used, cancelled, expired or
// after five wrong birth dates.
export const clinicalLinks = pgTable(
  "clinical_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "restrict" }),
    anamnesisId: uuid("anamnesis_id").notNull(),
    codeHash: text("code_hash").notNull().unique(),
    // The session opened by the right birth date; a new one replaces it.
    sessionHash: text("session_hash").unique(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "clinical_links_anamnesis_fk",
      columns: [t.clinicId, t.anamnesisId],
      foreignColumns: [anamneses.clinicId, anamneses.id],
    }).onDelete("cascade"),
    index("clinical_links_clinic_created_idx").on(t.clinicId, t.createdAt),
    uniqueIndex("clinical_links_active_idx")
      .on(t.anamnesisId)
      .where(sql`${t.usedAt} is null and ${t.cancelledAt} is null`),
    check("clinical_links_attempts_check", sql`${t.attempts} between 0 and 5`),
  ],
);
