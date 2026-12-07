import "server-only";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { DateTime } from "luxon";

import { inClinic, type Tx } from "@/db/client";
import {
  appointments,
  auditLogs,
  clinicalNoteAddenda,
  clinicalNotes,
  clinics,
  patients,
  professionals,
} from "@/db/schema";
import {
  auditedRecently,
  isRealDate,
  nextUpdatedAt,
  type Actor,
} from "@/modules/anamnesis/anamnesis";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";
import { listAppointmentUsage } from "@/modules/stock/stock";

import {
  addendumSchema,
  noteInputSchema,
  type NoteInput,
  type NoteStatus,
} from "./fields";

// Data functions for the session notes ("Evolução") of a patient. Every
// function takes the clinicId from the session and answers null / { ok: false }
// when the clinical module is off, an id is not a UUID, the row is missing or
// the patient was anonymized. Root only reads. The texts are health data: they
// are never logged, put in audit_logs.changes or in an error message.

export type NoteListItem = {
  id: string;
  performedOn: string;
  status: NoteStatus;
  appointmentId: string | null;
  professionalName: string;
  updatedAt: Date;
};

export type NoteRecord = NoteListItem &
  NoteInput & {
    patientId: string;
    professionalRegistration: string | null;
    completedAt: Date | null;
    addenda: { id: string; body: string; createdAt: Date }[];
  };

type Failure = { ok: false };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FAIL: Failure = { ok: false };

// True when the clinic has the clinical module and the patient is its own and
// not anonymized. Writes lock the patient row (share) so they wait behind a
// concurrent anonymization and then see it committed.
async function inScope(
  tx: Tx,
  clinicId: string,
  patientId: string,
  lock = false,
): Promise<boolean> {
  if (!UUID_PATTERN.test(patientId)) return false;
  const [clinic] = await tx
    .select({ modules: clinics.modules })
    .from(clinics)
    .where(eq(clinics.id, clinicId))
    .limit(1);
  if (!clinic?.modules.includes("clinical")) return false;
  const query = tx
    .select({ anonymizedAt: patients.anonymizedAt })
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)))
    .limit(1);
  const [patient] = await (lock ? query.for("share") : query);
  return !!patient && patient.anonymizedAt === null;
}

const rowOf = (clinicId: string, patientId: string, id: string) =>
  and(
    eq(clinicalNotes.id, id),
    eq(clinicalNotes.clinicId, clinicId),
    eq(clinicalNotes.patientId, patientId),
  );

function audit(
  tx: Tx,
  clinicId: string,
  actor: Actor,
  action: string,
  id: string,
  patientId: string,
) {
  return tx.insert(auditLogs).values({
    clinicId,
    actorType: "admin",
    actorUserId: actor.userId,
    action: `clinical_note.${action}`,
    entityType: "clinical_note",
    entityId: id,
    changes: { patientId, ...(actor.isRoot ? { root: true } : {}) },
  });
}

const listColumns = {
  id: clinicalNotes.id,
  performedOn: clinicalNotes.performedOn,
  status: clinicalNotes.status,
  appointmentId: clinicalNotes.appointmentId,
  professionalName: clinicalNotes.professionalName,
  updatedAt: clinicalNotes.updatedAt,
};

export async function listNotes(
  clinicId: string,
  patientId: string,
): Promise<NoteListItem[] | null> {
  return inClinic(clinicId, async (tx) => {
    if (!(await inScope(tx, clinicId, patientId))) return null;
    return tx
      .select(listColumns)
      .from(clinicalNotes)
      .where(
        and(
          eq(clinicalNotes.clinicId, clinicId),
          eq(clinicalNotes.patientId, patientId),
        ),
      )
      .orderBy(desc(clinicalNotes.performedOn), desc(clinicalNotes.createdAt));
  });
}

export async function getNote(
  clinicId: string,
  patientId: string,
  id: string,
): Promise<NoteRecord | null> {
  if (!UUID_PATTERN.test(id)) return null;
  return inClinic(clinicId, async (tx) => {
    if (!(await inScope(tx, clinicId, patientId))) return null;
    const [row] = await tx
      .select()
      .from(clinicalNotes)
      .where(rowOf(clinicId, patientId, id))
      .limit(1);
    if (!row) return null;
    const addenda = await tx
      .select({
        id: clinicalNoteAddenda.id,
        body: clinicalNoteAddenda.body,
        createdAt: clinicalNoteAddenda.createdAt,
      })
      .from(clinicalNoteAddenda)
      .where(
        and(
          eq(clinicalNoteAddenda.clinicId, clinicId),
          eq(clinicalNoteAddenda.noteId, id),
        ),
      )
      .orderBy(asc(clinicalNoteAddenda.createdAt), asc(clinicalNoteAddenda.id));
    return {
      id: row.id,
      patientId: row.patientId,
      appointmentId: row.appointmentId,
      status: row.status,
      performedOn: row.performedOn,
      professionalId: row.professionalId,
      professionalName: row.professionalName,
      professionalRegistration: row.professionalRegistration,
      procedure: row.procedure,
      complication: row.complication,
      guidance: row.guidance,
      nextSteps: row.nextSteps,
      products: row.products,
      completedAt: row.completedAt,
      updatedAt: row.updatedAt,
      addenda,
    };
  });
}

// "Usar a última como base": the procedure of the newest completed note, and
// nothing else (never lots, complications or next steps).
export async function latestProcedure(
  clinicId: string,
  patientId: string,
): Promise<string | null> {
  return inClinic(clinicId, async (tx) => {
    if (!(await inScope(tx, clinicId, patientId))) return null;
    const [row] = await tx
      .select({ procedure: clinicalNotes.procedure })
      .from(clinicalNotes)
      .where(
        and(
          eq(clinicalNotes.clinicId, clinicId),
          eq(clinicalNotes.patientId, patientId),
          eq(clinicalNotes.status, "completed"),
        ),
      )
      .orderBy(desc(clinicalNotes.performedOn), desc(clinicalNotes.completedAt))
      .limit(1);
    return row?.procedure || null;
  });
}

// The note of an appointment, if any (for the appointment page).
export async function findAppointmentNote(
  clinicId: string,
  appointmentId: string,
): Promise<{ id: string; patientId: string; status: NoteStatus } | null> {
  if (!UUID_PATTERN.test(appointmentId)) return null;
  return inClinic(clinicId, async (tx) => {
    const [row] = await tx
      .select({
        id: clinicalNotes.id,
        patientId: clinicalNotes.patientId,
        status: clinicalNotes.status,
      })
      .from(clinicalNotes)
      .where(
        and(
          eq(clinicalNotes.clinicId, clinicId),
          eq(clinicalNotes.appointmentId, appointmentId),
        ),
      )
      .limit(1);
    if (!row || !(await inScope(tx, clinicId, row.patientId))) return null;
    return row;
  });
}

async function professionalOf(tx: Tx, clinicId: string, id: string) {
  const [row] = await tx
    .select({
      id: professionals.id,
      name: professionals.name,
      registration: professionals.registration,
      isActive: professionals.isActive,
    })
    .from(professionals)
    .where(and(eq(professionals.clinicId, clinicId), eq(professionals.id, id)))
    .limit(1);
  return row;
}

// The note of a completed appointment: the existing one, or a new draft with
// the appointment's day, professional and the products used (not undone).
// Root only opens an existing one.
export async function openNoteForAppointment(
  clinicId: string,
  appointmentId: string,
  actor: Actor,
): Promise<{ ok: true; id: string; patientId: string } | Failure> {
  if (!UUID_PATTERN.test(appointmentId)) return FAIL;
  // Read before the transaction: it opens its own.
  const usage = actor.isRoot
    ? []
    : await listAppointmentUsage(clinicId, appointmentId);
  return inClinic(clinicId, async (tx) => {
    const [appointment] = await tx
      .select({
        patientId: appointments.patientId,
        professionalId: appointments.professionalId,
        status: appointments.status,
        startsAt: appointments.startsAt,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.id, appointmentId),
          eq(appointments.clinicId, clinicId),
        ),
      )
      .limit(1);
    if (!appointment) return FAIL;
    const { patientId } = appointment;
    if (!(await inScope(tx, clinicId, patientId, !actor.isRoot))) return FAIL;

    const existing = () =>
      tx
        .select({ id: clinicalNotes.id })
        .from(clinicalNotes)
        .where(
          and(
            eq(clinicalNotes.clinicId, clinicId),
            eq(clinicalNotes.appointmentId, appointmentId),
            eq(clinicalNotes.patientId, patientId),
          ),
        )
        .limit(1);
    const [found] = await existing();
    if (found) return { ok: true, id: found.id, patientId } as const;
    if (actor.isRoot || appointment.status !== "completed") return FAIL;

    const professional = await professionalOf(
      tx,
      clinicId,
      appointment.professionalId,
    );
    if (!professional) return FAIL;
    const [created] = await tx
      .insert(clinicalNotes)
      .values({
        clinicId,
        patientId,
        appointmentId,
        professionalId: professional.id,
        professionalName: professional.name,
        professionalRegistration: professional.registration,
        performedOn: DateTime.fromJSDate(appointment.startsAt, {
          zone: CLINIC_TIME_ZONE,
        }).toISODate()!,
        products: usage
          .filter((item) => !item.reversed)
          .map((item) => ({
            name: item.productName,
            quantity: item.quantity,
            lot: "",
            expiry: "",
          })),
        createdByUserId: actor.userId,
        updatedByUserId: actor.userId,
        updatedAt: new Date(),
      })
      // A second click waits for the first and then finds its note.
      .onConflictDoNothing({
        target: clinicalNotes.appointmentId,
        where: sql`${clinicalNotes.appointmentId} is not null`,
      })
      .returning({ id: clinicalNotes.id });
    if (!created) {
      const [again] = await existing();
      return again ? ({ ok: true, id: again.id, patientId } as const) : FAIL;
    }
    await audit(tx, clinicId, actor, "created", created.id, patientId);
    return { ok: true, id: created.id, patientId } as const;
  });
}

// A note without appointment, for `today`, with the first active professional.
export async function createLooseNote(
  clinicId: string,
  patientId: string,
  actor: Actor,
  today: string,
): Promise<
  { ok: true; id: string } | { ok: false; reason?: "no_professional" }
> {
  if (actor.isRoot) return FAIL;
  return inClinic(clinicId, async (tx) => {
    if (!(await inScope(tx, clinicId, patientId, true))) return FAIL;
    const [professional] = await tx
      .select({
        id: professionals.id,
        name: professionals.name,
        registration: professionals.registration,
      })
      .from(professionals)
      .where(
        and(
          eq(professionals.clinicId, clinicId),
          eq(professionals.isActive, true),
        ),
      )
      .orderBy(
        asc(professionals.sortOrder),
        asc(professionals.createdAt),
        asc(professionals.id),
      )
      .limit(1);
    if (!professional) return { ok: false, reason: "no_professional" } as const;
    const [row] = await tx
      .insert(clinicalNotes)
      .values({
        clinicId,
        patientId,
        professionalId: professional.id,
        professionalName: professional.name,
        professionalRegistration: professional.registration,
        performedOn: today,
        createdByUserId: actor.userId,
        updatedByUserId: actor.userId,
        updatedAt: new Date(),
      })
      .returning({ id: clinicalNotes.id });
    await audit(tx, clinicId, actor, "created", row!.id, patientId);
    return { ok: true, id: row!.id } as const;
  });
}

type SaveResult =
  | { ok: true; updatedAt: string }
  | {
      ok: false;
      reason: "not_found" | "conflict" | "invalid";
      fieldErrors?: Record<string, string>;
    };

// Saves a draft. `expectedUpdatedAt` is the version the person opened: when
// someone saved in between (the team shares one login), nothing is written.
export async function saveNote(
  clinicId: string,
  patientId: string,
  id: string,
  input: { note: unknown; expectedUpdatedAt: string },
  actor: Actor,
  today: string,
): Promise<SaveResult> {
  if (actor.isRoot || !UUID_PATTERN.test(id)) {
    return { ok: false, reason: "not_found" };
  }
  return inClinic(clinicId, async (tx): Promise<SaveResult> => {
    if (!(await inScope(tx, clinicId, patientId, true))) {
      return { ok: false, reason: "not_found" };
    }
    const [row] = await tx
      .select({
        status: clinicalNotes.status,
        professionalId: clinicalNotes.professionalId,
        updatedAt: clinicalNotes.updatedAt,
      })
      .from(clinicalNotes)
      .where(rowOf(clinicId, patientId, id))
      .for("update");
    if (!row) return { ok: false, reason: "not_found" };
    // Completed in another tab: reloading shows it.
    if (
      row.status !== "draft" ||
      row.updatedAt.toISOString() !== input.expectedUpdatedAt
    ) {
      return { ok: false, reason: "conflict" };
    }
    const parsed = noteInputSchema.safeParse(input.note);
    if (!parsed.success) {
      const products = parsed.error.issues.some(
        (issue) => issue.path[0] === "products",
      );
      return {
        ok: false,
        reason: "invalid",
        fieldErrors: products
          ? {
              products:
                "Confira os produtos: nome obrigatório e quantidade de 1 a 999.",
            }
          : { note: "Há campos inválidos." },
      };
    }
    const note = parsed.data;
    if (!isRealDate(note.performedOn) || note.performedOn > today) {
      return {
        ok: false,
        reason: "invalid",
        fieldErrors: { performedOn: "Informe uma data válida, até hoje." },
      };
    }
    // An inactive professional stays only when she is the one already chosen.
    const professional = await professionalOf(
      tx,
      clinicId,
      note.professionalId,
    );
    if (
      !professional ||
      (!professional.isActive && professional.id !== row.professionalId)
    ) {
      return {
        ok: false,
        reason: "invalid",
        fieldErrors: { professionalId: "Escolha a profissional." },
      };
    }
    const updatedAt = nextUpdatedAt(row.updatedAt);
    await tx
      .update(clinicalNotes)
      .set({
        ...note,
        professionalName: professional.name,
        professionalRegistration: professional.registration,
        updatedByUserId: actor.userId,
        updatedAt,
      })
      .where(rowOf(clinicId, patientId, id));
    const action = "clinical_note.updated";
    // One entry per half hour is enough.
    if (!(await auditedRecently(tx, clinicId, action, id))) {
      await audit(tx, clinicId, actor, "updated", id, patientId);
    }
    return { ok: true, updatedAt: updatedAt.toISOString() };
  });
}

export async function completeNote(
  clinicId: string,
  patientId: string,
  id: string,
  expectedUpdatedAt: string,
  actor: Actor,
): Promise<{ ok: true } | { ok: false; reason?: "conflict" | "incomplete" }> {
  if (actor.isRoot || !UUID_PATTERN.test(id)) return FAIL;
  return inClinic(clinicId, async (tx) => {
    if (!(await inScope(tx, clinicId, patientId, true))) return FAIL;
    const [row] = await tx
      .select({
        status: clinicalNotes.status,
        procedure: clinicalNotes.procedure,
        updatedAt: clinicalNotes.updatedAt,
      })
      .from(clinicalNotes)
      .where(rowOf(clinicId, patientId, id))
      .for("update");
    if (!row) return FAIL;
    if (
      row.status !== "draft" ||
      row.updatedAt.toISOString() !== expectedUpdatedAt
    ) {
      return { ok: false, reason: "conflict" } as const;
    }
    if (row.procedure.trim() === "") {
      return { ok: false, reason: "incomplete" } as const;
    }
    await tx
      .update(clinicalNotes)
      .set({
        status: "completed",
        completedAt: new Date(),
        updatedByUserId: actor.userId,
        updatedAt: nextUpdatedAt(row.updatedAt),
      })
      .where(rowOf(clinicId, patientId, id));
    await audit(tx, clinicId, actor, "completed", id, patientId);
    return { ok: true } as const;
  });
}

// Only a draft goes away; a completed note is kept (also by the database).
export async function deleteNote(
  clinicId: string,
  patientId: string,
  id: string,
  actor: Actor,
): Promise<{ ok: boolean }> {
  if (actor.isRoot || !UUID_PATTERN.test(id)) return FAIL;
  return inClinic(clinicId, async (tx) => {
    if (!(await inScope(tx, clinicId, patientId, true))) return FAIL;
    const [row] = await tx
      .select({ status: clinicalNotes.status })
      .from(clinicalNotes)
      .where(rowOf(clinicId, patientId, id))
      .for("update");
    if (!row || row.status !== "draft") return FAIL;
    await tx.delete(clinicalNotes).where(rowOf(clinicId, patientId, id));
    await audit(tx, clinicId, actor, "deleted", id, patientId);
    return { ok: true };
  });
}

// A dated correction of a completed note.
export async function addAddendum(
  clinicId: string,
  patientId: string,
  id: string,
  body: unknown,
  actor: Actor,
): Promise<{ ok: boolean }> {
  const parsed = addendumSchema.safeParse(body);
  if (actor.isRoot || !UUID_PATTERN.test(id) || !parsed.success) return FAIL;
  return inClinic(clinicId, async (tx) => {
    if (!(await inScope(tx, clinicId, patientId, true))) return FAIL;
    const [row] = await tx
      .select({ status: clinicalNotes.status })
      .from(clinicalNotes)
      .where(rowOf(clinicId, patientId, id))
      .limit(1);
    if (row?.status !== "completed") return FAIL;
    await tx.insert(clinicalNoteAddenda).values({
      clinicId,
      noteId: id,
      body: parsed.data,
      createdByUserId: actor.userId,
    });
    await audit(tx, clinicId, actor, "addendum", id, patientId);
    return { ok: true };
  });
}

// A note was opened: one entry per account every half hour.
export async function recordNoteViewed(
  clinicId: string,
  patientId: string,
  id: string,
  actor: Actor,
): Promise<void> {
  if (!UUID_PATTERN.test(id)) return;
  const action = "clinical_note.viewed";
  await inClinic(clinicId, async (tx) => {
    if (!(await inScope(tx, clinicId, patientId))) return;
    const [row] = await tx
      .select({ id: clinicalNotes.id })
      .from(clinicalNotes)
      .where(rowOf(clinicId, patientId, id))
      .limit(1);
    if (!row) return;
    if (await auditedRecently(tx, clinicId, action, id, actor.userId)) return;
    await audit(tx, clinicId, actor, "viewed", id, patientId);
  });
}
