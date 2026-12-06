import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { authDb, clientDb, inClinic, platformDb } from "@/db/client";
import { db, endPools } from "@/db/owner";
import {
  appointments,
  clinicalNoteAddenda,
  clinicalNotes,
  patients,
} from "@/db/schema";

import { CLINIC, defaultProfessional, otherClinic } from "../helpers/clinic";
import {
  newAppointment as appointment,
  newPatient as patient,
  pgCode,
} from "../helpers/clinical-notes";
import { unlocked } from "../helpers/unlocked";

// The session notes and their addenda in the database (migration 0051). Every
// record is fictitious and exists only during the test.

let other: string;
let patientA: string;
let patientB: string;
let professionalA: string;
let professionalB: string;
let appointmentA: string;
let appointmentB: string;

const note = (
  values: Partial<typeof clinicalNotes.$inferInsert> = {},
  clinicId = CLINIC,
) =>
  db
    .insert(clinicalNotes)
    .values({
      clinicId,
      patientId: clinicId === CLINIC ? patientA : patientB,
      professionalId: clinicId === CLINIC ? professionalA : professionalB,
      professionalName: "Profissional Fictícia",
      performedOn: "2026-12-04",
      procedure: "Procedimento fictício",
      ...values,
    })
    .returning({ id: clinicalNotes.id });

async function completed(
  values: Partial<typeof clinicalNotes.$inferInsert> = {},
) {
  const [row] = await note({
    status: "completed",
    completedAt: new Date(),
    ...values,
  });
  return row!.id;
}

beforeAll(async () => {
  other = await otherClinic();
  patientA = await patient(CLINIC, "Paciente Evolução A", "+5511900000301");
  patientB = await patient(other, "Paciente Evolução B", "+5511900000302");
  professionalA = (await defaultProfessional(CLINIC)).id;
  professionalB = (await defaultProfessional(other)).id;
  appointmentA = await appointment(CLINIC, patientA);
  appointmentB = await appointment(other, patientB);
});

afterAll(async () => {
  await unlocked(async (tx) => {
    await tx.delete(clinicalNoteAddenda);
    await tx
      .delete(clinicalNotes)
      .where(inArray(clinicalNotes.patientId, [patientA, patientB]));
  });
  await db
    .delete(appointments)
    .where(inArray(appointments.id, [appointmentA, appointmentB]));
  await db.delete(patients).where(inArray(patients.id, [patientA, patientB]));
  await endPools();
});

describe("clinical notes database", () => {
  it.each([
    ["app_client", clientDb],
    ["app_auth", authDb],
    ["app_platform", platformDb],
  ])("%s reads neither notes nor addenda", async (_role, database) => {
    expect(await pgCode(database.select().from(clinicalNotes))).toBe("42501");
    expect(await pgCode(database.select().from(clinicalNoteAddenda))).toBe(
      "42501",
    );
  });

  it("the panel of another clinic sees no note", async () => {
    const [row] = await note();
    const ids = async (clinicId: string) =>
      (await inClinic(clinicId, (tx) => tx.select().from(clinicalNotes))).map(
        (r) => r.id,
      );
    expect(await ids(CLINIC)).toContain(row!.id);
    expect(await ids(other)).not.toContain(row!.id);
  });

  it("a note points at nothing of another clinic", async () => {
    expect(await pgCode(note({ patientId: patientB }))).toBe("23503");
    expect(await pgCode(note({ appointmentId: appointmentB }))).toBe("23503");
    expect(await pgCode(note({ professionalId: professionalB }))).toBe("23503");
  });

  it("an appointment has one note; loose ones are many", async () => {
    await note({ appointmentId: appointmentA });
    expect(await pgCode(note({ appointmentId: appointmentA }))).toBe("23505");
    await note();
    await note();
  });

  it("a draft is edited and deleted", async () => {
    const [row] = await note();
    const where = eq(clinicalNotes.id, row!.id);
    await inClinic(CLINIC, (tx) =>
      tx.update(clinicalNotes).set({ procedure: "Outro" }).where(where),
    );
    await inClinic(CLINIC, (tx) => tx.delete(clinicalNotes).where(where));
  });

  it("a completed note refuses update and delete", async () => {
    const id = await completed();
    const where = eq(clinicalNotes.id, id);
    const update = (values: object) =>
      pgCode(
        inClinic(CLINIC, (tx) =>
          tx.update(clinicalNotes).set(values).where(where),
        ),
      );
    expect(await update({ procedure: "Mudou" })).toBe("23514");
    expect(await update({ status: "draft", completedAt: null })).toBe("23514");
    expect(
      await pgCode(
        inClinic(CLINIC, (tx) => tx.delete(clinicalNotes).where(where)),
      ),
    ).toBe("23514");
  });

  it("a completed note follows its patient in the same clinic", async () => {
    const id = await completed();
    const otherPatient = await patient(
      CLINIC,
      "Paciente Evolução Mesma",
      "+5511900000303",
    );
    const move = (patientId: string) =>
      inClinic(CLINIC, (tx) =>
        tx
          .update(clinicalNotes)
          .set({ patientId })
          .where(eq(clinicalNotes.id, id)),
      );
    await move(otherPatient);
    await move(patientA);
    await db.delete(patients).where(eq(patients.id, otherPatient));
  });

  it("an addendum goes only on a completed note and never changes", async () => {
    const [draft] = await note();
    const addendum = (noteId: string) =>
      inClinic(CLINIC, (tx) =>
        tx
          .insert(clinicalNoteAddenda)
          .values({ clinicId: CLINIC, noteId, body: "Correção fictícia" })
          .returning({ id: clinicalNoteAddenda.id }),
      );
    expect(await pgCode(addendum(draft!.id))).toBe("23514");
    const [row] = await addendum(await completed());
    const where = eq(clinicalNoteAddenda.id, row!.id);
    expect(
      await pgCode(
        db.update(clinicalNoteAddenda).set({ body: "Mudou" }).where(where),
      ),
    ).toBe("23514");
    expect(await pgCode(db.delete(clinicalNoteAddenda).where(where))).toBe(
      "23514",
    );
    expect(
      await pgCode(
        inClinic(CLINIC, (tx) =>
          tx.update(clinicalNoteAddenda).set({ body: "Mudou" }).where(where),
        ),
      ),
    ).toBe("42501");
    expect(
      await pgCode(
        inClinic(CLINIC, (tx) => tx.delete(clinicalNoteAddenda).where(where)),
      ),
    ).toBe("42501");
  });

  it("texts over 4000 characters and 31 products are refused", async () => {
    expect(await pgCode(note({ procedure: "x".repeat(4001) }))).toBe("23514");
    const product = { name: "P", quantity: 1, lot: "", expiry: "" };
    expect(
      await pgCode(
        note({ products: Array.from({ length: 31 }, () => product) }),
      ),
    ).toBe("23514");
  });

  it("monitoring counts the completed notes of the last 30 days", async () => {
    const result = await platformDb.execute<{
      clinic_id: string;
      notes_completed: number;
    }>(sql`select clinic_id, notes_completed from platform_clinical_usage()`);
    const row = result.rows.find((r) => r.clinic_id === CLINIC);
    expect(Number(row!.notes_completed)).toBeGreaterThanOrEqual(1);
    const otherRow = result.rows.find((r) => r.clinic_id === other);
    expect(Number(otherRow!.notes_completed)).toBe(0);
  });
});
