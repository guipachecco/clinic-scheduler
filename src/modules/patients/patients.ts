import "server-only";

import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { inClinic, type Tx } from "@/db/client";
import { findPgError, isUniqueViolation } from "@/db/errors";
import {
  anamneses,
  clinicalNotes,
  appointments,
  auditLogs,
  patients,
  returnContacts,
  userPhotos,
} from "@/db/schema";

import { cancelActiveLinks } from "@/modules/anamnesis/links";
import { CLINICAL_TEMPLATE_IDS } from "@/modules/anamnesis/template";
import { getClinicTimezone } from "@/modules/clinic-page/panel";

import { ageTurning, birthdayKeys } from "./birthdays";
import {
  normalizeName,
  type PatientFormInput,
  type PatientFormValues,
} from "./fields";

// Data functions for the patient registry of one clinic: every function takes
// the clinicId from the session and stays inside that clinic, so the same
// person may be registered in two clinics. No patient data is ever logged,
// written to audit_logs.changes or put in an error message.

export type ActionResult =
  | { ok: true; id: string; remindersOffer?: number }
  | {
      ok: false;
      fieldErrors: Partial<Record<keyof PatientFormInput, string>>;
      existingPatientId?: string;
    };

export type PatientRecord = {
  id: string;
  name: string;
  nickname: string | null;
  cpf: string | null;
  rg: string | null;
  phone: string | null;
  landlinePhone: string | null;
  email: string | null;
  birthDate: string | null;
  gender: PatientFormValues["gender"];
  referralSource: PatientFormValues["referralSource"];
  referredBy: string | null;
  notes: string | null;
  noReturnContact: boolean;
  createdAt: Date;
  updatedAt: Date;
  anonymizedAt: Date | null;
  photoId: string | null;
};

export type PatientListItem = {
  id: string;
  name: string;
  nickname: string | null;
  phone: string | null;
  birthDate: string | null;
  anonymizedAt: Date | null;
  photoId: string | null;
  // Her next booking and her latest completed visit.
  nextAt: Date | null;
  lastAt: Date | null;
};

// nameNormalized carries the sort-key value (see SORT_KEY), which for an
// anonymized patient is the normalized label rather than a column value.
export type PatientCursor = { nameNormalized: string; id: string };

export const PAGE_SIZE = 50;
export const ANONYMIZED_NAME = "Paciente anonimizado";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CPF_TAKEN = "Já existe um paciente com este CPF.";
const PHONE_TAKEN = "Já existe um paciente com este WhatsApp e nome.";

const FORM_KEYS = [
  "name",
  "nickname",
  "cpf",
  "rg",
  "phone",
  "landlinePhone",
  "email",
  "birthDate",
  "gender",
  "referralSource",
  "referredBy",
  "notes",
  "noReturnContact",
] as const satisfies readonly (keyof PatientFormValues)[];

function rowValues(values: PatientFormValues) {
  return { ...values, nameNormalized: normalizeName(values.name) };
}

// Looks for another patient that would clash with these values.
async function findConflict(
  tx: Pick<Tx, "select">,
  clinicId: string,
  values: PatientFormValues,
  excludeId?: string,
): Promise<ActionResult | null> {
  const notSelf = excludeId ? sql`${patients.id} <> ${excludeId}` : undefined;
  const sameClinic = eq(patients.clinicId, clinicId);
  if (values.cpf) {
    const [row] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(sameClinic, eq(patients.cpf, values.cpf), notSelf))
      .limit(1);
    if (row) {
      return {
        ok: false,
        fieldErrors: { cpf: CPF_TAKEN },
        existingPatientId: row.id,
      };
    }
  }
  // No phone, no phone conflict: the name alone does not identify her.
  if (!values.phone) return null;
  const [row] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(
      and(
        sameClinic,
        eq(patients.phone, values.phone),
        eq(patients.nameNormalized, normalizeName(values.name)),
        notSelf,
      ),
    )
    .limit(1);
  if (row) {
    return {
      ok: false,
      fieldErrors: { phone: PHONE_TAKEN },
      existingPatientId: row.id,
    };
  }
  return null;
}

// Turns a unique-index violation from a concurrent write into the same answer
// the pre-check gives.
async function conflictFromError(
  error: unknown,
  clinicId: string,
  values: PatientFormValues,
  excludeId?: string,
): Promise<ActionResult | null> {
  if (
    !isUniqueViolation(error, "patients_cpf_idx") &&
    !isUniqueViolation(error, "patients_phone_name_idx")
  ) {
    return null;
  }
  const conflict = await inClinic(clinicId, (tx) =>
    findConflict(tx, clinicId, values, excludeId),
  );
  if (conflict) return conflict;
  const constraint = findPgError(error)?.constraint;
  return {
    ok: false,
    fieldErrors:
      constraint === "patients_cpf_idx"
        ? { cpf: CPF_TAKEN }
        : { phone: PHONE_TAKEN },
  };
}

export async function createPatient(
  clinicId: string,
  values: PatientFormValues,
  actorUserId: string,
): Promise<ActionResult> {
  try {
    return await inClinic(clinicId, async (tx): Promise<ActionResult> => {
      const conflict = await findConflict(tx, clinicId, values);
      if (conflict) return conflict;
      const [row] = await tx
        .insert(patients)
        .values({ ...rowValues(values), clinicId })
        .returning({ id: patients.id });
      await tx.insert(auditLogs).values({
        clinicId,
        actorType: "admin",
        actorUserId,
        action: "patient.created",
        entityType: "patient",
        entityId: row!.id,
      });
      return { ok: true, id: row!.id };
    });
  } catch (error) {
    const conflict = await conflictFromError(error, clinicId, values);
    if (conflict) return conflict;
    throw error;
  }
}

function upcomingWithoutReminder(
  clinicId: string,
  patientId: string,
  now: Date,
) {
  return and(
    eq(appointments.clinicId, clinicId),
    eq(appointments.patientId, patientId),
    eq(appointments.status, "confirmed"),
    eq(appointments.whatsappReminder, false),
    gt(appointments.startsAt, now),
  );
}

// Turns the WhatsApp reminder on in her upcoming confirmed bookings (the lead
// time stays what each one has). Returns how many changed; 0 without a phone.
export async function enableUpcomingReminders(
  clinicId: string,
  patientId: string,
  actorUserId: string,
  now: Date = new Date(),
): Promise<number> {
  if (!UUID_PATTERN.test(patientId)) return 0;
  return inClinic(clinicId, async (tx) => {
    const [patient] = await tx
      .select({ phone: patients.phone, anonymizedAt: patients.anonymizedAt })
      .from(patients)
      .where(and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)));
    if (!patient?.phone || patient.anonymizedAt) return 0;
    const changed = await tx
      .update(appointments)
      .set({ whatsappReminder: true })
      .where(upcomingWithoutReminder(clinicId, patientId, now))
      .returning({ id: appointments.id });
    if (changed.length > 0) {
      await tx.insert(auditLogs).values({
        clinicId,
        actorType: "admin",
        actorUserId,
        action: "patient.reminders_enabled",
        entityType: "patient",
        entityId: patientId,
        changes: { appointments: changed.length },
      });
    }
    return changed.length;
  });
}

// An update of a missing or anonymized patient returns
// { ok: false, fieldErrors: {} } and writes nothing.
export async function updatePatient(
  clinicId: string,
  id: string,
  values: PatientFormValues,
  actorUserId: string,
): Promise<ActionResult> {
  if (!UUID_PATTERN.test(id)) return { ok: false, fieldErrors: {} };
  try {
    return await inClinic(clinicId, async (tx): Promise<ActionResult> => {
      const [current] = await tx
        .select()
        .from(patients)
        .where(and(eq(patients.id, id), eq(patients.clinicId, clinicId)))
        .for("update");
      if (!current || current.anonymizedAt) {
        return { ok: false, fieldErrors: {} };
      }
      const conflict = await findConflict(tx, clinicId, values, id);
      if (conflict) return conflict;

      const fields = FORM_KEYS.filter((key) => current[key] !== values[key]);
      if (fields.length === 0) return { ok: true, id };
      const phoneAdded = current.phone === null && values.phone !== null;

      await tx
        .update(patients)
        .set({
          ...rowValues(values),
          // Another phone has not written to Zemana's number yet.
          ...(values.phone !== current.phone
            ? { whatsappOptInAt: null, whatsappSenderId: null }
            : {}),
        })
        .where(and(eq(patients.id, id), eq(patients.clinicId, clinicId)));
      // The anamnesis link was sent to the old phone.
      if (values.phone !== current.phone) {
        await cancelActiveLinks(tx, clinicId, id);
      }
      await tx.insert(auditLogs).values({
        clinicId,
        actorType: "admin",
        actorUserId,
        action: "patient.updated",
        entityType: "patient",
        entityId: id,
        changes: { fields },
      });
      if (!phoneAdded) return { ok: true, id };
      // Her upcoming confirmed bookings have no reminder yet: offer it.
      const [offer] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(appointments)
        .where(upcomingWithoutReminder(clinicId, id, new Date()));
      return { ok: true, id, remindersOffer: offer?.n ?? 0 };
    });
  } catch (error) {
    const conflict = await conflictFromError(error, clinicId, values, id);
    if (conflict) return conflict;
    throw error;
  }
}

// Returns anonymized patients too (anonymizedAt set). Null for a missing
// patient and for an id that is not a UUID.
export async function getPatient(
  clinicId: string,
  id: string,
): Promise<PatientRecord | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .select({
        id: patients.id,
        name: patients.name,
        nickname: patients.nickname,
        cpf: patients.cpf,
        rg: patients.rg,
        phone: patients.phone,
        landlinePhone: patients.landlinePhone,
        email: patients.email,
        birthDate: patients.birthDate,
        gender: patients.gender,
        referralSource: patients.referralSource,
        referredBy: patients.referredBy,
        notes: patients.notes,
        noReturnContact: patients.noReturnContact,
        createdAt: patients.createdAt,
        updatedAt: patients.updatedAt,
        anonymizedAt: patients.anonymizedAt,
        photoId: userPhotos.id,
      })
      .from(patients)
      .leftJoin(userPhotos, eq(userPhotos.userId, patients.userId))
      .where(and(eq(patients.id, id), eq(patients.clinicId, clinicId)))
      .limit(1),
  );
  return row ?? null;
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

const ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ";
const PLAIN = "aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN";

// Approximates normalizeName in SQL for the nickname column: removes accents
// from the fixed list above (not every Unicode diacritic), lowercases, and
// collapses inner whitespace.
const nicknameNormalized = sql`btrim(regexp_replace(lower(translate(${patients.nickname}, ${ACCENTED}, ${PLAIN})), '\\s+', ' ', 'g'))`;

// Anonymized patients have no normalized name, so they sort and match by the
// normalized label instead.
const SORT_KEY = sql`coalesce(${patients.nameNormalized}, ${normalizeName(ANONYMIZED_NAME)})`;

// Never logs the term. Digit terms (3+ digits, ignoring . - ( ) + and spaces)
// match CPF and phones; anything else matches name and nickname.
export async function searchPatients(
  clinicId: string,
  input: {
    term: string;
    after?: PatientCursor;
    includeAnonymized?: boolean;
  },
): Promise<{ items: PatientListItem[]; next?: PatientCursor }> {
  const term = input.term.trim();
  const digits = term.replace(/[.\-()+\s]/g, "");
  const conditions: SQL[] = [eq(patients.clinicId, clinicId)];

  // Anonymized patients are hidden unless explicitly asked for.
  if (!input.includeAnonymized) conditions.push(isNull(patients.anonymizedAt));

  if (/^\d{3,}$/.test(digits)) {
    const pattern = `%${digits}%`;
    conditions.push(
      or(
        sql`${patients.cpf} like ${pattern}`,
        sql`${patients.phone} like ${pattern}`,
        sql`${patients.landlinePhone} like ${pattern}`,
      )!,
    );
  } else if (term !== "") {
    const pattern = `%${escapeLike(normalizeName(term))}%`;
    conditions.push(
      or(
        sql`${SORT_KEY} like ${pattern}`,
        sql`${nicknameNormalized} like ${pattern}`,
      )!,
    );
  }

  if (input.after) {
    conditions.push(
      sql`(${SORT_KEY}, ${patients.id}) > (${input.after.nameNormalized}, ${input.after.id}::uuid)`,
    );
  }

  const now = new Date();
  const { rows, visits } = await inClinic(clinicId, async (tx) => {
    const rows = await tx
      .select({
        id: patients.id,
        name: patients.name,
        sortKey: sql<string>`${SORT_KEY}`,
        nickname: patients.nickname,
        phone: patients.phone,
        birthDate: patients.birthDate,
        anonymizedAt: patients.anonymizedAt,
        photoId: userPhotos.id,
      })
      .from(patients)
      .leftJoin(userPhotos, eq(userPhotos.userId, patients.userId))
      .where(and(...conditions))
      .orderBy(asc(SORT_KEY), asc(patients.id))
      .limit(PAGE_SIZE + 1);
    if (rows.length === 0) return { rows, visits: [] };
    const visits = await tx
      .select({
        patientId: appointments.patientId,
        nextAt:
          sql<Date | null>`min(${appointments.startsAt}) filter (where ${gte(appointments.startsAt, now)} and ${inArray(appointments.status, ["requested", "confirmed"])})`.mapWith(
            appointments.startsAt,
          ),
        lastAt:
          sql<Date | null>`max(${appointments.startsAt}) filter (where ${lt(appointments.startsAt, now)} and ${eq(appointments.status, "completed")})`.mapWith(
            appointments.startsAt,
          ),
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          inArray(
            appointments.patientId,
            rows.map((row) => row.id),
          ),
        ),
      )
      .groupBy(appointments.patientId);
    return { rows, visits };
  });
  const visitsOf = new Map(visits.map((row) => [row.patientId, row]));

  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  const hasMore = rows.length > PAGE_SIZE;
  return {
    items: page.map((row) => ({
      id: row.id,
      name: row.name,
      nickname: row.nickname,
      phone: row.phone,
      birthDate: row.birthDate,
      anonymizedAt: row.anonymizedAt,
      photoId: row.photoId,
      nextAt: visitsOf.get(row.id)?.nextAt ?? null,
      lastAt: visitsOf.get(row.id)?.lastAt ?? null,
    })),
    ...(hasMore && last
      ? { next: { nameNormalized: last.sortKey, id: last.id } }
      : {}),
  };
}

export type BirthdayItem = {
  id: string;
  name: string;
  nickname: string | null;
  phone: string | null;
  age: number;
};

// Today's birthdays in the clinic time zone, alphabetical. Anonymized and
// provisional (pending link) records never show. Feb 29 people are listed on
// Feb 28 in non-leap years.
export async function listBirthdays(
  clinicId: string,
  now: Date = new Date(),
): Promise<{ date: string; items: BirthdayItem[] }> {
  const timezone = await getClinicTimezone(clinicId);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const keys = birthdayKeys(date);

  const rows = await inClinic(clinicId, (tx) =>
    tx
      .select({
        id: patients.id,
        name: patients.name,
        nickname: patients.nickname,
        phone: patients.phone,
        birthDate: patients.birthDate,
      })
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, clinicId),
          isNull(patients.anonymizedAt),
          isNull(patients.pendingLinkPatientId),
          inArray(sql`to_char(${patients.birthDate}, 'MM-DD')`, keys),
        ),
      )
      .orderBy(asc(SORT_KEY), asc(patients.id)),
  );

  return {
    date,
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      nickname: row.nickname,
      phone: row.phone,
      // Safe: the to_char filter above only matches rows with a birth date.
      age: ageTurning(row.birthDate!, date),
    })),
  };
}

// "Clientes sumidas": the last thing done for her is a lapse-days-old (or
// older) completed appointment, and nothing is booked ahead. Longest
// absence first. shortcut: capped at 200 rows, enough for one clinic's list.
export const LAPSE_DAYS = [30, 60, 90, 180] as const;
export type LapseDays = (typeof LAPSE_DAYS)[number];

export type LapsedPatient = {
  id: string;
  name: string;
  nickname: string | null;
  phone: string | null;
  lastVisitAt: Date;
  lastServiceName: string;
};

export async function listLapsedPatients(
  clinicId: string,
  days: LapseDays,
  now: Date = new Date(),
): Promise<LapsedPatient[]> {
  const cutoff = new Date(now.getTime() - days * 86_400_000);
  const ahead = alias(appointments, "ahead");
  return inClinic(clinicId, async (tx) => {
    const last = tx
      .selectDistinctOn([appointments.patientId], {
        patientId: appointments.patientId,
        startsAt: appointments.startsAt,
        serviceName: appointments.serviceName,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          eq(appointments.status, "completed"),
        ),
      )
      .orderBy(appointments.patientId, sql`${appointments.startsAt} desc`)
      .as("last_visit");
    const rows = await tx
      .select({
        id: patients.id,
        name: patients.name,
        nickname: patients.nickname,
        phone: patients.phone,
        lastVisitAt: last.startsAt,
        lastServiceName: last.serviceName,
      })
      .from(patients)
      .innerJoin(last, eq(last.patientId, patients.id))
      .where(
        and(
          eq(patients.clinicId, clinicId),
          isNull(patients.anonymizedAt),
          isNull(patients.pendingLinkPatientId),
          lt(last.startsAt, cutoff),
          notExists(
            tx
              .select({ one: sql`1` })
              .from(ahead)
              .where(
                and(
                  eq(ahead.clinicId, clinicId),
                  eq(ahead.patientId, patients.id),
                  inArray(ahead.status, ["requested", "confirmed"]),
                  gte(ahead.startsAt, now),
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(last.startsAt), asc(patients.id))
      .limit(200);
    return rows;
  });
}

export async function anonymizePatient(
  clinicId: string,
  id: string,
  actorUserId: string,
): Promise<
  | { ok: true }
  | {
      ok: false;
      reason: "not_found" | "has_future_appointments" | "has_clinical_record";
    }
> {
  if (!UUID_PATTERN.test(id)) return { ok: false, reason: "not_found" };
  return inClinic(clinicId, async (tx) => {
    const [current] = await tx
      .select({ id: patients.id, anonymizedAt: patients.anonymizedAt })
      .from(patients)
      .where(and(eq(patients.id, id), eq(patients.clinicId, clinicId)))
      .for("update");
    if (!current || current.anonymizedAt) {
      return { ok: false, reason: "not_found" } as const;
    }
    const [future] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.patientId, id),
          inArray(appointments.status, ["requested", "confirmed"]),
          gt(appointments.startsAt, new Date()),
        ),
      )
      .limit(1);
    if (future)
      return { ok: false, reason: "has_future_appointments" } as const;

    // A completed clinical anamnesis may have to be kept for years, so the
    // clinic has to judge the request: nothing is erased.
    const [record] = await tx
      .select({ id: anamneses.id })
      .from(anamneses)
      .where(
        and(
          eq(anamneses.clinicId, clinicId),
          eq(anamneses.patientId, id),
          eq(anamneses.status, "completed"),
          inArray(anamneses.template, [...CLINICAL_TEMPLATE_IDS]),
        ),
      )
      .limit(1);
    if (record) return { ok: false, reason: "has_clinical_record" } as const;
    // A completed session note too (locked by the database anyway).
    const [note] = await tx
      .select({ id: clinicalNotes.id })
      .from(clinicalNotes)
      .where(
        and(
          eq(clinicalNotes.clinicId, clinicId),
          eq(clinicalNotes.patientId, id),
          eq(clinicalNotes.status, "completed"),
        ),
      )
      .limit(1);
    if (note) return { ok: false, reason: "has_clinical_record" } as const;
    await tx
      .delete(clinicalNotes)
      .where(
        and(
          eq(clinicalNotes.clinicId, clinicId),
          eq(clinicalNotes.patientId, id),
        ),
      );

    await tx
      .delete(returnContacts)
      .where(
        and(
          eq(returnContacts.clinicId, clinicId),
          eq(returnContacts.patientId, id),
        ),
      );
    // Other health data does not outlive the identity it described.
    await tx
      .delete(anamneses)
      .where(
        and(eq(anamneses.clinicId, clinicId), eq(anamneses.patientId, id)),
      );
    await tx
      .update(patients)
      .set({
        name: ANONYMIZED_NAME,
        nameNormalized: null,
        phone: null,
        email: null,
        nickname: null,
        cpf: null,
        rg: null,
        landlinePhone: null,
        birthDate: null,
        gender: null,
        referralSource: null,
        referredBy: null,
        notes: null,
        // The account no longer books as this patient.
        userId: null,
        whatsappOptInAt: null,
        whatsappSenderId: null,
        anonymizedAt: new Date(),
      })
      .where(and(eq(patients.id, id), eq(patients.clinicId, clinicId)));
    await tx.insert(auditLogs).values({
      clinicId,
      actorType: "admin",
      actorUserId,
      action: "patient.anonymized",
      entityType: "patient",
      entityId: id,
    });
    return { ok: true } as const;
  });
}
