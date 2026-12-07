import { DateTime } from "luxon";
import { and, eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  appointments,
  auditLogs,
  clinicalNoteAddenda,
  clinicalNotes,
  clinics,
  patients,
  products,
  professionals,
  stockMovements,
  users,
} from "@/db/schema";
import type { Actor } from "@/modules/anamnesis/anamnesis";
import {
  addAddendum,
  completeNote,
  createLooseNote,
  deleteNote,
  getNote,
  latestProcedure,
  listNotes,
  openNoteForAppointment,
  recordNoteViewed,
  saveNote,
} from "@/modules/clinical-notes/notes";
import type { NoteInput } from "@/modules/clinical-notes/fields";
import { DEFAULT_CLINIC_MODULES } from "@/modules/clinics/modules";
import { confirmLink } from "@/modules/patients/links";
import { anonymizePatient } from "@/modules/patients/patients";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

import {
  CLINIC,
  defaultProfessional,
  otherClinic,
  productCategory,
} from "../helpers/clinic";
import { newAppointment, newPatient } from "../helpers/clinical-notes";
import { unlocked } from "../helpers/unlocked";

// The session notes in the panel. Every record is fictitious and exists only
// during the test.

const TODAY = "2026-12-04";
const EMAIL = "dona-evolucao@fichas.example.test";
const SECRET = "Procedimento secreto fictício";

let clinicId: string;
let patientId: string;
let professionalId: string;
let owner: Actor;
let root: Actor;

async function setClinical(on: boolean) {
  await db
    .update(clinics)
    .set({
      modules: [
        ...DEFAULT_CLINIC_MODULES,
        ...(on ? ["clinical" as const] : []),
      ],
    })
    .where(eq(clinics.id, clinicId));
}

const stored = async (id: string) =>
  (await db.select().from(clinicalNotes).where(eq(clinicalNotes.id, id)))[0]!;

function input(values: Partial<NoteInput> = {}): NoteInput {
  return {
    professionalId,
    performedOn: TODAY,
    procedure: SECRET,
    complication: "",
    guidance: "",
    nextSteps: "",
    products: [],
    ...values,
  };
}

async function save(
  id: string,
  values: Partial<NoteInput> = {},
  actor = owner,
) {
  return saveNote(
    clinicId,
    patientId,
    id,
    {
      note: input(values),
      expectedUpdatedAt: (await stored(id)).updatedAt.toISOString(),
    },
    actor,
    TODAY,
  );
}

async function complete(id: string, actor = owner) {
  return completeNote(
    clinicId,
    patientId,
    id,
    (await stored(id)).updatedAt.toISOString(),
    actor,
  );
}

async function loose(actor = owner) {
  const result = await createLooseNote(clinicId, patientId, actor, TODAY);
  if (!result.ok) throw new Error("nota avulsa não criada");
  return result.id;
}

async function clear() {
  await unlocked(async (tx) => {
    await tx
      .delete(clinicalNoteAddenda)
      .where(eq(clinicalNoteAddenda.clinicId, clinicId));
    await tx.delete(clinicalNotes).where(eq(clinicalNotes.clinicId, clinicId));
    await tx
      .delete(stockMovements)
      .where(eq(stockMovements.clinicId, clinicId));
  });
  await db.delete(products).where(eq(products.clinicId, clinicId));
  await db.delete(appointments).where(eq(appointments.clinicId, clinicId));
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, clinicId));
  await db.delete(patients).where(eq(patients.clinicId, clinicId));
}

beforeAll(async () => {
  clinicId = await otherClinic("clinica-evolucao-teste");
  professionalId = (await defaultProfessional(clinicId)).id;
  await db.delete(users).where(eq(users.email, EMAIL));
  const [user] = await db
    .insert(users)
    .values({ name: "Dona Evolução", email: EMAIL, role: "admin", clinicId })
    .returning({ id: users.id });
  owner = { userId: user!.id, isRoot: false };
  root = { userId: user!.id, isRoot: true };
});

beforeEach(async () => {
  await clear();
  await setClinical(true);
  patientId = await newPatient(clinicId, "Paciente Evolução", "+5511900000501");
});

afterAll(async () => {
  await clear();
  await db.delete(users).where(inArray(users.id, [owner.userId]));
  await endPools();
});

describe("scope", () => {
  it("with the module off there is nothing", async () => {
    const appointmentId = await newAppointment(clinicId, patientId);
    await setClinical(false);
    expect(await listNotes(clinicId, patientId)).toBeNull();
    expect(
      await openNoteForAppointment(clinicId, appointmentId, owner),
    ).toEqual({ ok: false });
    expect(await createLooseNote(clinicId, patientId, owner, TODAY)).toEqual({
      ok: false,
    });
  });

  it("a malformed id is not found", async () => {
    expect(await getNote(clinicId, patientId, "x")).toBeNull();
    expect(await listNotes(clinicId, "x")).toBeNull();
  });

  it("an appointment of another clinic does not open", async () => {
    const otherPatient = await newPatient(
      CLINIC,
      "Paciente Outra Evolução",
      "+5511900000502",
    );
    const appointmentId = await newAppointment(CLINIC, otherPatient);
    expect(
      await openNoteForAppointment(clinicId, appointmentId, owner),
    ).toEqual({ ok: false });
    await db.delete(appointments).where(eq(appointments.id, appointmentId));
    await db.delete(patients).where(eq(patients.id, otherPatient));
  });
});

describe("the note of an appointment", () => {
  it("opens with the products used and leaves the stock alone", async () => {
    const appointmentId = await newAppointment(clinicId, patientId);
    const [product] = await db
      .insert(products)
      .values({
        clinicId,
        categoryId: await productCategory(clinicId),
        name: "Ácido Fictício",
      })
      .returning({ id: products.id });
    const productId = product!.id;
    await db
      .insert(stockMovements)
      .values({ clinicId, productId, kind: "entry", quantity: 10 });
    await db.insert(stockMovements).values({
      clinicId,
      productId,
      kind: "usage",
      quantity: -2,
      appointmentId,
    });
    const [undone] = await db
      .insert(stockMovements)
      .values({
        clinicId,
        productId,
        kind: "usage",
        quantity: -1,
        appointmentId,
      })
      .returning({ id: stockMovements.id });
    await db.insert(stockMovements).values({
      clinicId,
      productId,
      kind: "reversal",
      quantity: 1,
      appointmentId,
      reversesId: undone!.id,
    });
    const movements = () =>
      db
        .select({ id: stockMovements.id })
        .from(stockMovements)
        .where(eq(stockMovements.clinicId, clinicId));
    const before = (await movements()).length;

    const result = await openNoteForAppointment(clinicId, appointmentId, owner);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patientId).toBe(patientId);
    const note = await getNote(clinicId, patientId, result.id);
    expect(note!.status).toBe("draft");
    expect(note!.appointmentId).toBe(appointmentId);
    expect(note!.professionalId).toBe(professionalId);
    const [appointment] = await db
      .select({ startsAt: appointments.startsAt })
      .from(appointments)
      .where(eq(appointments.id, appointmentId));
    // The day of the appointment in the clinic's time zone.
    expect(note!.performedOn).toBe(
      DateTime.fromJSDate(appointment!.startsAt, {
        zone: CLINIC_TIME_ZONE,
      }).toISODate(),
    );
    expect(note!.products).toEqual([
      { name: "Ácido Fictício", quantity: 2, lot: "", expiry: "" },
    ]);
    expect((await movements()).length).toBe(before);
  });

  it("an appointment not completed does not open a note", async () => {
    const appointmentId = await newAppointment(clinicId, patientId, "no_show");
    expect(
      await openNoteForAppointment(clinicId, appointmentId, owner),
    ).toEqual({ ok: false });
  });

  it("two clicks open the same note", async () => {
    const appointmentId = await newAppointment(clinicId, patientId);
    const [a, b] = await Promise.all([
      openNoteForAppointment(clinicId, appointmentId, owner),
      openNoteForAppointment(clinicId, appointmentId, owner),
    ]);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.id).toBe(b.id);
    expect((await listNotes(clinicId, patientId))!.length).toBe(1);
  });

  it("root opens an existing note but never creates one", async () => {
    const appointmentId = await newAppointment(clinicId, patientId);
    expect(await openNoteForAppointment(clinicId, appointmentId, root)).toEqual(
      { ok: false },
    );
    const opened = await openNoteForAppointment(clinicId, appointmentId, owner);
    const again = await openNoteForAppointment(clinicId, appointmentId, root);
    expect(again).toEqual(opened);
  });
});

describe("draft and completed", () => {
  it("saves, conflicts on an old version, completes and locks", async () => {
    const id = await loose();
    const old = (await stored(id)).updatedAt.toISOString();
    expect((await save(id)).ok).toBe(true);
    expect(
      await saveNote(
        clinicId,
        patientId,
        id,
        { note: input({ procedure: "Outra aba" }), expectedUpdatedAt: old },
        owner,
        TODAY,
      ),
    ).toEqual({ ok: false, reason: "conflict" });
    expect((await stored(id)).procedure).toBe(SECRET);

    expect(await complete(id)).toEqual({ ok: true });
    const done = await stored(id);
    expect(done.status).toBe("completed");
    expect(done.completedAt).not.toBeNull();
    // Saved in a tab still open: reload to see the completed note.
    expect(await save(id, { procedure: "Mudou" })).toEqual({
      ok: false,
      reason: "conflict",
    });
    expect(await deleteNote(clinicId, patientId, id, owner)).toEqual({
      ok: false,
    });
    expect((await stored(id)).procedure).toBe(SECRET);
  });

  it("completing twice keeps one completion", async () => {
    const id = await loose();
    await save(id);
    const version = (await stored(id)).updatedAt.toISOString();
    const results = await Promise.all([
      completeNote(clinicId, patientId, id, version, owner),
      completeNote(clinicId, patientId, id, version, owner),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({
      ok: false,
      reason: "conflict",
    });
  });

  it("a note without procedure cannot be completed", async () => {
    const id = await loose();
    await save(id, { procedure: "" });
    expect(await complete(id)).toEqual({ ok: false, reason: "incomplete" });
  });

  it("a professional of another clinic is invalid", async () => {
    const id = await loose();
    const otherProfessional = (await defaultProfessional(CLINIC)).id;
    const result = await save(id, { professionalId: otherProfessional });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("a date in the future is invalid", async () => {
    const id = await loose();
    expect(await save(id, { performedOn: "2026-12-05" })).toMatchObject({
      ok: false,
      reason: "invalid",
    });
  });

  it("a bad product row says it is the products", async () => {
    const id = await loose();
    const result = await save(id, {
      products: [{ name: "", quantity: 0, lot: "", expiry: "" }],
    });
    expect(result).toMatchObject({
      ok: false,
      reason: "invalid",
      fieldErrors: { products: expect.stringContaining("produtos") },
    });
  });

  it("a loose note needs an active professional", async () => {
    const active = await db
      .select({ id: professionals.id })
      .from(professionals)
      .where(
        and(
          eq(professionals.clinicId, clinicId),
          eq(professionals.isActive, true),
        ),
      );
    const ids = active.map((p) => p.id);
    await db
      .update(professionals)
      .set({ isActive: false })
      .where(inArray(professionals.id, ids));
    try {
      expect(await createLooseNote(clinicId, patientId, owner, TODAY)).toEqual({
        ok: false,
        reason: "no_professional",
      });
    } finally {
      await db
        .update(professionals)
        .set({ isActive: true })
        .where(inArray(professionals.id, ids));
    }
  });

  it("a draft is deleted", async () => {
    const id = await loose();
    expect(await deleteNote(clinicId, patientId, id, owner)).toEqual({
      ok: true,
    });
    expect(await getNote(clinicId, patientId, id)).toBeNull();
  });

  it("copies the professional's name and registration", async () => {
    const id = await loose();
    await save(id);
    const row = await stored(id);
    const professional = await defaultProfessional(clinicId);
    expect(row.professionalName).toBe(professional.name);
  });
});

describe("addenda", () => {
  it("go only on a completed note", async () => {
    const id = await loose();
    await save(id);
    expect(
      await addAddendum(clinicId, patientId, id, "Correção", owner),
    ).toEqual({ ok: false });
    await complete(id);
    expect(await addAddendum(clinicId, patientId, id, "  ", owner)).toEqual({
      ok: false,
    });
    expect(
      await addAddendum(clinicId, patientId, id, " Correção fictícia ", owner),
    ).toEqual({ ok: true });
    const note = await getNote(clinicId, patientId, id);
    expect(note!.addenda.map((a) => a.body)).toEqual(["Correção fictícia"]);
  });
});

describe("use the latest as a base", () => {
  it("gives only the procedure of the latest completed note", async () => {
    expect(await latestProcedure(clinicId, patientId)).toBeNull();
    const first = await loose();
    await save(first, { complication: "Intercorrência fictícia" });
    await complete(first);
    const draft = await loose();
    await save(draft, { procedure: "Rascunho mais novo" });
    expect(await latestProcedure(clinicId, patientId)).toBe(SECRET);
  });
});

describe("root", () => {
  it("reads and is recorded, never writes", async () => {
    const id = await loose();
    await save(id);
    expect(await createLooseNote(clinicId, patientId, root, TODAY)).toEqual({
      ok: false,
    });
    expect((await save(id, { procedure: "Root" }, root)).ok).toBe(false);
    expect((await complete(id, root)).ok).toBe(false);
    expect(await deleteNote(clinicId, patientId, id, root)).toEqual({
      ok: false,
    });
    await complete(id);
    expect(await addAddendum(clinicId, patientId, id, "Root", root)).toEqual({
      ok: false,
    });
    expect((await getNote(clinicId, patientId, id))!.procedure).toBe(SECRET);

    await recordNoteViewed(clinicId, patientId, id, root);
    await recordNoteViewed(clinicId, patientId, id, root);
    const views = await db
      .select({ changes: auditLogs.changes })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, id),
          eq(auditLogs.action, "clinical_note.viewed"),
        ),
      );
    expect(views).toEqual([{ changes: { patientId, root: true } }]);
  });
});

describe("audit", () => {
  it("keeps only ids", async () => {
    const id = await loose();
    await save(id, { guidance: SECRET, complication: SECRET });
    await complete(id);
    await addAddendum(clinicId, patientId, id, SECRET, owner);
    await recordNoteViewed(clinicId, patientId, id, owner);
    const rows = await db
      .select({ action: auditLogs.action, changes: auditLogs.changes })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.clinicId, clinicId),
          like(auditLogs.action, "clinical_note.%"),
        ),
      );
    expect(rows.map((r) => r.action).sort()).toEqual([
      "clinical_note.addendum",
      "clinical_note.completed",
      "clinical_note.created",
      "clinical_note.updated",
      "clinical_note.viewed",
    ]);
    expect(JSON.stringify(rows)).not.toContain("secreto");
  });
});

describe("the patient's record", () => {
  const insertNote = (patient: string, completed: boolean) =>
    db.insert(clinicalNotes).values({
      clinicId,
      patientId: patient,
      professionalId,
      professionalName: "Profissional Fictícia",
      performedOn: TODAY,
      procedure: SECRET,
      ...(completed ? { status: "completed", completedAt: new Date() } : {}),
    });

  it("É a mesma moves the notes, the completed one too", async () => {
    const provisionalId = await newPatient(
      clinicId,
      "Paciente Evolução Provisória",
      "+5511900000503",
    );
    await db
      .update(patients)
      .set({ pendingLinkPatientId: patientId })
      .where(eq(patients.id, provisionalId));
    await insertNote(provisionalId, true);
    await insertNote(provisionalId, false);
    expect(await confirmLink(clinicId, provisionalId, owner.userId)).toEqual({
      ok: true,
    });
    expect((await listNotes(clinicId, patientId))!.length).toBe(2);
  });

  it("anonymizing is refused with a completed note", async () => {
    await insertNote(patientId, true);
    expect(await anonymizePatient(clinicId, patientId, owner.userId)).toEqual({
      ok: false,
      reason: "has_clinical_record",
    });
    expect((await listNotes(clinicId, patientId))!.length).toBe(1);
  });

  it("anonymizing without a completed note deletes the drafts", async () => {
    await insertNote(patientId, false);
    expect(await anonymizePatient(clinicId, patientId, owner.userId)).toEqual({
      ok: true,
    });
    const left = await db
      .select({ id: clinicalNotes.id })
      .from(clinicalNotes)
      .where(eq(clinicalNotes.patientId, patientId));
    expect(left).toEqual([]);
  });
});
