import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { NoteProduct } from "@/modules/clinical-notes/fields";

import { users } from "./auth";
import { appointments, clinics, patients, professionals } from "./clinic";
import { createdAt, updatedAt } from "./columns";

// The professional's record of a session (migration 0050): one per
// appointment, or loose (no appointment). A draft is edited and deleted; a
// completed one is locked by the trigger clinical_notes_locked, and a
// correction is an addendum. Only the panel reaches these tables. The texts are
// health data: never logged, audited or put in an error.
export const clinicalNotes = pgTable(
  "clinical_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "restrict" }),
    patientId: uuid("patient_id").notNull(),
    appointmentId: uuid("appointment_id"),
    professionalId: uuid("professional_id").notNull(),
    // Copied on every save, so a completed note keeps the name it was signed
    // with when the professional is renamed.
    professionalName: text("professional_name").notNull(),
    professionalRegistration: text("professional_registration"),
    performedOn: date("performed_on", { mode: "string" }).notNull(),
    status: text("status", { enum: ["draft", "completed"] })
      .notNull()
      .default("draft"),
    procedure: text("procedure").notNull().default(""),
    complication: text("complication").notNull().default(""),
    guidance: text("guidance").notNull().default(""),
    nextSteps: text("next_steps").notNull().default(""),
    // Products and lots, as text: the stock is never touched.
    products: jsonb("products").$type<NoteProduct[]>().notNull().default([]),
    completedAt: timestamp("completed_at", { withTimezone: true }),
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
    unique("clinical_notes_clinic_id_id_unique").on(t.clinicId, t.id),
    foreignKey({
      name: "clinical_notes_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "clinical_notes_appointment_fk",
      columns: [t.clinicId, t.appointmentId],
      foreignColumns: [appointments.clinicId, appointments.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "clinical_notes_professional_fk",
      columns: [t.clinicId, t.professionalId],
      foreignColumns: [professionals.clinicId, professionals.id],
    }).onDelete("restrict"),
    uniqueIndex("clinical_notes_appointment_idx")
      .on(t.appointmentId)
      .where(sql`${t.appointmentId} is not null`),
    index("clinical_notes_patient_idx").on(
      t.clinicId,
      t.patientId,
      t.performedOn.desc(),
    ),
    check(
      "clinical_notes_status_check",
      sql`${t.status} in ('draft', 'completed')
        and (${t.status} = 'completed') = (${t.completedAt} is not null)`,
    ),
    check(
      "clinical_notes_professional_check",
      sql`char_length(${t.professionalName}) between 1 and 60
        and (${t.professionalRegistration} is null or char_length(${t.professionalRegistration}) <= 40)`,
    ),
    check(
      "clinical_notes_texts_check",
      sql`char_length(${t.procedure}) <= 4000 and char_length(${t.complication}) <= 4000
        and char_length(${t.guidance}) <= 4000 and char_length(${t.nextSteps}) <= 4000`,
    ),
    check(
      "clinical_notes_products_check",
      sql`jsonb_typeof(${t.products}) = 'array' and jsonb_array_length(${t.products}) <= 30
        and pg_column_size(${t.products}) <= 50000`,
    ),
  ],
);

// A dated correction of a completed note. Never changes nor goes away
// (trigger clinical_note_addenda_locked; the panel may only insert).
export const clinicalNoteAddenda = pgTable(
  "clinical_note_addenda",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "restrict" }),
    noteId: uuid("note_id").notNull(),
    body: text("body").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "clinical_note_addenda_note_fk",
      columns: [t.clinicId, t.noteId],
      foreignColumns: [clinicalNotes.clinicId, clinicalNotes.id],
    }).onDelete("restrict"),
    index("clinical_note_addenda_note_idx").on(t.noteId, t.createdAt),
    check(
      "clinical_note_addenda_body_check",
      sql`char_length(${t.body}) between 1 and 4000`,
    ),
  ],
);
