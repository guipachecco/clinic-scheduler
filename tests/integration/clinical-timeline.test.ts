import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  anamneses,
  appointments,
  clinicalNotes,
  clinics,
  patients,
  paymentMethods,
  receipts,
} from "@/db/schema";
import { getTimeline } from "@/modules/clinical-notes/timeline";
import { DEFAULT_CLINIC_MODULES } from "@/modules/clinics/modules";

import { defaultProfessional, otherClinic } from "../helpers/clinic";
import { newAppointment, newPatient } from "../helpers/clinical-notes";
import { unlocked } from "../helpers/unlocked";

// The timeline of the patient's record. Every record is fictitious and exists
// only during the test.

const SECRET = "Procedimento secreto da linha do tempo";

let clinicId: string;
let patientId: string;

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

async function clear() {
  await unlocked(async (tx) => {
    await tx.delete(clinicalNotes).where(eq(clinicalNotes.clinicId, clinicId));
    await tx.delete(anamneses).where(eq(anamneses.clinicId, clinicId));
  });
  await db.delete(receipts).where(eq(receipts.clinicId, clinicId));
  await db.delete(appointments).where(eq(appointments.clinicId, clinicId));
  await db.delete(patients).where(eq(patients.clinicId, clinicId));
}

beforeAll(async () => {
  clinicId = await otherClinic("clinica-linha-do-tempo-teste");
});

beforeEach(async () => {
  await clear();
  await setClinical(true);
  patientId = await newPatient(clinicId, "Paciente Linha", "+5511900000601");
});

afterAll(async () => {
  await clear();
  await endPools();
});

async function fill() {
  const appointmentId = await newAppointment(clinicId, patientId);
  await db.insert(anamneses).values({
    clinicId,
    patientId,
    template: "facial-v1",
    takenOn: "2026-11-20",
    status: "completed",
    answers: { facial_queixa: SECRET },
  });
  await db.insert(clinicalNotes).values({
    clinicId,
    patientId,
    appointmentId,
    professionalId: (await defaultProfessional(clinicId)).id,
    professionalName: "Profissional Linha",
    performedOn: "2026-11-21",
    procedure: SECRET,
  });
  const [method] = await db
    .insert(paymentMethods)
    .values({ clinicId, name: `Pix linha ${Date.now()}` })
    .returning({ id: paymentMethods.id });
  const receipt = (reversed: boolean) => ({
    clinicId,
    patientId,
    description: "Sessão",
    amountCents: 15000,
    paymentMethodId: method!.id,
    receivedOn: "2026-11-22",
    ...(reversed
      ? { reversedAt: new Date(), reversalReason: "Erro de digitação" }
      : {}),
  });
  await db.insert(receipts).values([receipt(false), receipt(true)]);
}

describe("getTimeline", () => {
  it("joins appointments, anamneses, notes and payments, newest first", async () => {
    await fill();
    const items = await getTimeline(clinicId, patientId, {
      kind: null,
      finance: true,
    });
    expect(items!.map((i) => i.kind)).toEqual([
      "payment",
      "note",
      "anamnesis",
      "appointment",
    ]);
    expect(items![0]!.detail).toBe("R$ 150,00");
    expect(JSON.stringify(items)).not.toContain("secreto");
  });

  it("filters by kind and leaves payments out without finance", async () => {
    await fill();
    const notes = await getTimeline(clinicId, patientId, {
      kind: "note",
      finance: true,
    });
    expect(notes!.map((i) => i.kind)).toEqual(["note"]);
    const all = await getTimeline(clinicId, patientId, {
      kind: null,
      finance: false,
    });
    expect(all!.some((i) => i.kind === "payment")).toBe(false);
  });

  it("is null with the module off or for another clinic", async () => {
    await setClinical(false);
    expect(
      await getTimeline(clinicId, patientId, { kind: null, finance: true }),
    ).toBeNull();
    await setClinical(true);
    const other = await otherClinic();
    expect(
      await getTimeline(other, patientId, { kind: null, finance: true }),
    ).toBeNull();
  });
});
