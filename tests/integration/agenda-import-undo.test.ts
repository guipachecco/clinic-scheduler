import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  agendaImports,
  appointments,
  auditLogs,
  clinicalNotes,
  patients,
  paymentMethods,
  receipts,
  returnContacts,
  serviceCategories,
  services,
  users,
} from "@/db/schema";
import type { CalendarEvent } from "@/modules/agenda-import/ics";
import { buildReview } from "@/modules/agenda-import/review";
import { importAgenda } from "@/modules/agenda-import/run";
import {
  latestUndoableImport,
  undoAgendaImport,
} from "@/modules/agenda-import/undo";

import { defaultProfessional, otherClinic } from "../helpers/clinic";

// Undoing a calendar import. In a clinic of its own; every record is fictitious.

const NOW = new Date("2034-12-01T12:00:00Z");
const HOUR = 60 * 60 * 1000;
const DOMAIN = "@desfazer-importacao.example.test";

let clinicId: string;
let professionalId: string;
let ownerId: string;

const at = (hhmm: string) => new Date(`2035-01-02T${hhmm}:00Z`);

let seq = 0;
function event(summary: string, startsAt: Date): CalendarEvent {
  seq += 1;
  return {
    uid: `undo-uid-${seq}`,
    startsAt,
    endsAt: new Date(startsAt.getTime() + HOUR),
    allDay: false,
    summary,
    description: "",
  };
}

// Imports one event per [name, time] pair and returns the import id.
async function importEvents(...list: [string, string][]) {
  const { rows } = await buildReview(
    clinicId,
    list.map(([name, time]) => event(name, at(time))),
    { professionalId, now: NOW },
  );
  const r = await importAgenda(
    clinicId,
    ownerId,
    { rows, professionalId, reminders: false },
    NOW,
  );
  if (!r.ok) throw new Error(r.formError);
  return r.importId;
}

const undo = (importId: string, now = NOW) =>
  undoAgendaImport(clinicId, importId, ownerId, now);

const remaining = () =>
  db.select().from(appointments).where(eq(appointments.clinicId, clinicId));

async function clearClinic() {
  await db.delete(receipts).where(eq(receipts.clinicId, clinicId));
  await db.delete(returnContacts).where(eq(returnContacts.clinicId, clinicId));
  await db.delete(paymentMethods).where(eq(paymentMethods.clinicId, clinicId));
  await db.delete(clinicalNotes).where(eq(clinicalNotes.clinicId, clinicId));
  await db.delete(appointments).where(eq(appointments.clinicId, clinicId));
  await db.delete(patients).where(eq(patients.clinicId, clinicId));
  await db.delete(agendaImports).where(eq(agendaImports.clinicId, clinicId));
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, clinicId));
}

beforeAll(async () => {
  clinicId = await otherClinic("clinica-desfazer-importacao");
  await clearClinic();
  await db.delete(users).where(like(users.email, `%${DOMAIN}`));
  await db.delete(services).where(eq(services.clinicId, clinicId));
  await db
    .delete(serviceCategories)
    .where(eq(serviceCategories.clinicId, clinicId));
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId, name: "Desfazer cat", slug: "desfazer-cat" })
    .returning({ id: serviceCategories.id });
  await db.insert(services).values({
    clinicId,
    categoryId: category!.id,
    name: "Escova",
    slug: "desfazer-escova",
    durationMinutes: 60,
    isActive: true,
  });
  const [owner] = await db
    .insert(users)
    .values({
      name: "Dona Fictícia",
      email: `dona${DOMAIN}`,
      role: "admin",
      clinicId,
      emailVerified: true,
    })
    .returning({ id: users.id });
  ownerId = owner!.id;
  professionalId = (await defaultProfessional(clinicId)).id;
});

beforeEach(clearClinic);

afterAll(async () => {
  await clearClinic();
  await db.delete(users).where(like(users.email, `%${DOMAIN}`));
  await db.delete(services).where(eq(services.clinicId, clinicId));
  await db
    .delete(serviceCategories)
    .where(eq(serviceCategories.clinicId, clinicId));
  await endPools();
});

describe("undoAgendaImport", () => {
  it("removes untouched appointments and the new patients of the import", async () => {
    const id = await importEvents(
      ["Joana escova", "13:00"],
      ["Bia escova", "15:00"],
    );
    expect(await undo(id)).toEqual({
      ok: true,
      removedAppointments: 2,
      keptAppointments: {
        past: 0,
        changed: 0,
        paid: 0,
        sold: 0,
        clinicalRecord: 0,
        other: 0,
      },
      removedPatients: 2,
      keptPatients: 0,
    });
    expect(await remaining()).toHaveLength(0);
    expect(
      await db.select().from(patients).where(eq(patients.clinicId, clinicId)),
    ).toHaveLength(0);
  });

  it("keeps an appointment that was rescheduled or changed status", async () => {
    const id = await importEvents(
      ["Joana escova", "13:00"],
      ["Bia escova", "15:00"],
    );
    const [first, second] = await remaining().then((l) =>
      l.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()),
    );
    await db.insert(auditLogs).values({
      clinicId,
      actorType: "admin",
      action: "appointment.rescheduled",
      entityType: "appointment",
      entityId: first!.id,
      changes: {},
    });
    await db.insert(auditLogs).values({
      clinicId,
      actorType: "admin",
      action: "appointment.reminder_sent",
      entityType: "appointment",
      entityId: second!.id,
      changes: {},
    });
    const r = await undo(id);
    expect(r).toMatchObject({
      ok: true,
      removedAppointments: 1,
      keptAppointments: { changed: 1 },
      removedPatients: 1,
      keptPatients: 1,
    });
    expect((await remaining()).map((a) => a.id)).toEqual([first!.id]);

    // A status other than confirmed is also touched.
    const id2 = await importEvents(["Carla escova", "17:00"]);
    await db
      .update(appointments)
      .set({ status: "completed" })
      .where(eq(appointments.importId, id2));
    expect(await undo(id2)).toMatchObject({
      removedAppointments: 0,
      keptAppointments: { changed: 1 },
    });
  });

  it("keeps an appointment with a payment, sale or clinical note", async () => {
    const id = await importEvents(["Joana escova", "13:00"]);
    const [appt] = await remaining();
    await db.insert(clinicalNotes).values({
      clinicId,
      patientId: appt!.patientId,
      appointmentId: appt!.id,
      professionalId,
      professionalName: "Profissional Fictícia",
      performedOn: "2035-01-02",
    });
    expect(await undo(id)).toMatchObject({
      removedAppointments: 0,
      keptAppointments: { clinicalRecord: 1 },
      removedPatients: 0,
      keptPatients: 1,
    });
    expect(await remaining()).toHaveLength(1);
  });

  it("keeps a new patient who has another appointment or an online account", async () => {
    const id = await importEvents(
      ["Joana escova", "13:00"],
      ["Bia escova", "15:00"],
    );
    const list = await db
      .select()
      .from(patients)
      .where(eq(patients.clinicId, clinicId));
    const joana = list.find((p) => p.name === "Joana")!;
    const bia = list.find((p) => p.name === "Bia")!;
    // Joana gets a second appointment outside the import.
    const [base] = await remaining();
    await db.insert(appointments).values({
      ...base!,
      id: undefined,
      patientId: joana.id,
      importId: null,
      importUid: null,
      startsAt: at("18:00"),
      endsAt: at("19:00"),
      occupiedFrom: at("18:00"),
      occupiedUntil: at("19:00"),
    } as never);
    // Bia has an online account.
    const [account] = await db
      .insert(users)
      .values({
        name: "Bia Cliente",
        email: `bia${DOMAIN}`,
        role: "client",
        emailVerified: true,
      } as never)
      .returning({ id: users.id });
    await db
      .update(patients)
      .set({ userId: account!.id })
      .where(eq(patients.id, bia.id));
    expect(await undo(id)).toMatchObject({
      removedAppointments: 2,
      removedPatients: 0,
      keptPatients: 2,
    });
    await db
      .update(patients)
      .set({ userId: null })
      .where(eq(patients.id, bia.id));
  });

  it("never deletes a patient that existed before the import", async () => {
    await db.insert(patients).values({
      clinicId,
      name: "Carla",
      nameNormalized: "carla",
    });
    const id = await importEvents(["Carla escova", "13:00"]);
    expect(await undo(id)).toMatchObject({
      removedAppointments: 1,
      removedPatients: 0,
      keptPatients: 0,
    });
    expect(
      await db.select().from(patients).where(eq(patients.clinicId, clinicId)),
    ).toHaveLength(1);
  });

  it("refuses after 24 hours", async () => {
    const id = await importEvents(["Joana escova", "13:00"]);
    expect(await undo(id, new Date(NOW.getTime() + 25 * HOUR))).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(await remaining()).toHaveLength(1);
  });

  it("refuses a second undo and an unknown import", async () => {
    const id = await importEvents(["Joana escova", "13:00"]);
    await undo(id);
    expect(await undo(id)).toEqual({ ok: false, reason: "already_undone" });
    expect(await undo("00000000-0000-4000-8000-000000000000")).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("marks undone_at and logs counts only", async () => {
    const id = await importEvents(["Joana escova", "13:00"]);
    await undo(id);
    const [row] = await db
      .select()
      .from(agendaImports)
      .where(eq(agendaImports.id, id));
    expect(row!.undoneAt).toEqual(NOW);
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "agenda.import_undone"));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      entityId: id,
      changes: {
        removedAppointments: 1,
        keptAppointments: {
          past: 0,
          changed: 0,
          paid: 0,
          sold: 0,
          clinicalRecord: 0,
          other: 0,
        },
        removedPatients: 1,
        keptPatients: 0,
      },
    });
    expect(JSON.stringify(logs[0]!.changes)).not.toMatch(/Joana/);
  });
});

describe("undoAgendaImport, what stays and why", () => {
  it("keeps appointments that already happened, even untouched", async () => {
    const id = await importEvents(["Joana escova", "13:00"]);
    // The appointment is moved back in time, as if the day had come.
    const start = new Date(NOW.getTime() - 2 * HOUR);
    const end = new Date(start.getTime() + HOUR);
    await db
      .update(appointments)
      .set({
        startsAt: start,
        endsAt: end,
        occupiedFrom: start,
        occupiedUntil: end,
      })
      .where(eq(appointments.importId, id));
    expect(await undo(id)).toMatchObject({
      removedAppointments: 0,
      keptAppointments: { past: 1 },
      removedPatients: 0,
      keptPatients: 1,
    });
    expect(await remaining()).toHaveLength(1);
  });

  it("counts one reason per appointment and keeps the paid one", async () => {
    const id = await importEvents(["Joana escova", "13:00"]);
    const [appt] = await remaining();
    const [method] = await db
      .insert(paymentMethods)
      .values({ clinicId, name: "Pix desfazer" })
      .returning({ id: paymentMethods.id });
    await db.insert(receipts).values({
      clinicId,
      appointmentId: appt!.id,
      patientId: appt!.patientId,
      description: "Escova",
      amountCents: 5000,
      paymentMethodId: method!.id,
      receivedOn: "2034-12-01",
    });
    expect(await undo(id)).toMatchObject({
      removedAppointments: 0,
      keptAppointments: { paid: 1, changed: 0 },
    });
  });

  it("keeps a new patient with return contacts, and her appointments as changed", async () => {
    const id = await importEvents(["Joana escova", "13:00"]);
    const [appt] = await remaining();
    await db
      .insert(returnContacts)
      .values({ clinicId, patientId: appt!.patientId });
    expect(await undo(id)).toMatchObject({
      removedAppointments: 0,
      keptAppointments: { changed: 1 },
      removedPatients: 0,
      keptPatients: 1,
    });
    expect(
      await db
        .select()
        .from(returnContacts)
        .where(eq(returnContacts.clinicId, clinicId)),
    ).toHaveLength(1);
  });

  it("keeps a new patient the owner edited after the import", async () => {
    const id = await importEvents(["Joana escova", "13:00"]);
    const [appt] = await remaining();
    await db.insert(auditLogs).values({
      clinicId,
      actorType: "admin",
      action: "patient.reminders_enabled",
      entityType: "patient",
      entityId: appt!.patientId,
      changes: {},
      createdAt: new Date(Date.now() + 1000),
    });
    expect(await undo(id)).toMatchObject({
      removedAppointments: 0,
      keptAppointments: { changed: 1 },
      removedPatients: 0,
      keptPatients: 1,
    });
  });
});

describe("latestUndoableImport", () => {
  it("gives the latest import still inside 24 hours and not undone", async () => {
    expect(await latestUndoableImport(clinicId, NOW)).toBeNull();
    const id = await importEvents(["Joana escova", "13:00"]);
    expect(await latestUndoableImport(clinicId, NOW)).toEqual({
      id,
      undoUntil: new Date(NOW.getTime() + 24 * HOUR),
      imported: 1,
    });
    // An import that brought nothing is not worth offering to undo.
    await db.insert(agendaImports).values({
      clinicId,
      createdByUserId: ownerId,
      createdAt: new Date(NOW.getTime() + 1000),
      undoUntil: new Date(NOW.getTime() + 24 * HOUR),
      importedCount: 0,
    });
    expect((await latestUndoableImport(clinicId, NOW))?.id).toBe(id);
    expect(
      await latestUndoableImport(clinicId, new Date(NOW.getTime() + 25 * HOUR)),
    ).toBeNull();
    await undo(id);
    expect(await latestUndoableImport(clinicId, NOW)).toBeNull();
  });
});
