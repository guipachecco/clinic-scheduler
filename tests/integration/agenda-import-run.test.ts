import { and, eq, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  agendaImports,
  appointments,
  auditLogs,
  patients,
  serviceCategories,
  services,
  users,
} from "@/db/schema";
import type { CalendarEvent } from "@/modules/agenda-import/ics";
import { buildReview, type ReviewRow } from "@/modules/agenda-import/review";
import { importAgenda } from "@/modules/agenda-import/run";

import { defaultProfessional, otherClinic } from "../helpers/clinic";

// Writing the reviewed rows of a calendar import as appointments. In a
// clinic of its own; every record is fictitious.

const NOW = new Date("2034-12-01T12:00:00Z");
const HOUR = 60 * 60 * 1000;
const DOMAIN = "@gravar-importacao.example.test";

let clinicId: string;
let professionalId: string;
let escovaId: string;
let ownerId: string;

// 2035-01-02 is a Tuesday; 13:00 UTC = 10:00 in São Paulo.
const at = (hhmm: string) => new Date(`2035-01-02T${hhmm}:00Z`);

let seq = 0;
function event(summary: string, startsAt: Date): CalendarEvent {
  seq += 1;
  return {
    uid: `run-uid-${seq}`,
    startsAt,
    endsAt: new Date(startsAt.getTime() + HOUR),
    allDay: false,
    summary,
    description: "",
  };
}

async function review(events: CalendarEvent[]): Promise<ReviewRow[]> {
  const { rows } = await buildReview(clinicId, events, {
    professionalId,
    now: NOW,
  });
  return rows;
}

const run = (rows: ReviewRow[], reminders = false) =>
  importAgenda(clinicId, ownerId, { rows, professionalId, reminders }, NOW);

async function createPatient(name: string, phone: string | null = null) {
  const [row] = await db
    .insert(patients)
    .values({ clinicId, name, nameNormalized: name.toLowerCase(), phone })
    .returning({ id: patients.id });
  return row!.id;
}

function imported() {
  return db
    .select()
    .from(appointments)
    .where(eq(appointments.clinicId, clinicId))
    .orderBy(appointments.startsAt);
}

async function clearClinic() {
  await db.delete(appointments).where(eq(appointments.clinicId, clinicId));
  await db.delete(patients).where(eq(patients.clinicId, clinicId));
  await db.delete(agendaImports).where(eq(agendaImports.clinicId, clinicId));
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, clinicId));
}

beforeAll(async () => {
  clinicId = await otherClinic("clinica-gravar-importacao");
  await clearClinic();
  await db.delete(users).where(like(users.email, `%${DOMAIN}`));
  await db.delete(services).where(eq(services.clinicId, clinicId));
  await db
    .delete(serviceCategories)
    .where(eq(serviceCategories.clinicId, clinicId));
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId, name: "Gravar cat", slug: "gravar-cat" })
    .returning({ id: serviceCategories.id });
  const [service] = await db
    .insert(services)
    .values({
      clinicId,
      categoryId: category!.id,
      name: "Escova",
      slug: "gravar-escova",
      durationMinutes: 60,
      isActive: true,
    })
    .returning({ id: services.id });
  escovaId = service!.id;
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

describe("importAgenda", () => {
  it("imports checked rows as confirmed admin appointments with import_id and uid", async () => {
    const rows = await review([
      event("Joana escova", at("13:00")),
      event("Bia escova", at("15:00")),
    ]);
    const result = await run(rows);
    if (!result.ok) throw new Error(result.formError);
    expect(result).toMatchObject({ imported: 2, skipped: 0, failed: [] });

    const list = await imported();
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      status: "confirmed",
      source: "admin",
      serviceId: escovaId,
      professionalId,
      importId: result.importId,
      importUid: rows[0]!.uid,
      startsAt: at("13:00"),
      endsAt: at("14:00"),
      reminderLeadMinutes: 1440,
    });
    expect(list[1]!.importUid).toBe(rows[1]!.uid);

    const [row] = await db
      .select()
      .from(agendaImports)
      .where(eq(agendaImports.id, result.importId));
    expect(row).toMatchObject({
      createdByUserId: ownerId,
      createdAt: NOW,
      undoUntil: new Date(NOW.getTime() + 24 * HOUR),
      undoneAt: null,
      importedCount: 2,
      newPatientsCount: 2,
      skippedCount: 0,
    });
  });

  it("creates new patients with import_id and without phone", async () => {
    const carla = await createPatient("Carla");
    const rows = await review([
      event("Joana escova", at("13:00")),
      event("Bia escova 11 90000-5502", at("14:00")),
      event("bia escova", at("15:00")),
      event("Carla escova 11 90000-5503", at("16:00")),
    ]);
    const result = await run(rows);
    if (!result.ok) throw new Error(result.formError);
    expect(result).toMatchObject({
      imported: 4,
      newPatients: 2,
      withoutPhone: 1,
    });

    const list = await db
      .select()
      .from(patients)
      .where(eq(patients.clinicId, clinicId));
    expect(list).toHaveLength(3);
    const byName = Object.fromEntries(list.map((p) => [p.name, p]));
    expect(byName.Joana).toMatchObject({
      phone: null,
      importId: result.importId,
    });
    // The same name twice in one import is one patient.
    expect(byName.Bia).toMatchObject({
      phone: "+5511900005502",
      importId: result.importId,
    });
    // An existing patient without phone gets the one from the calendar, but
    // never an import_id.
    expect(byName.Carla).toMatchObject({
      id: carla,
      phone: "+5511900005503",
      importId: null,
    });
  });

  it("turns reminders on only for rows with phone when asked", async () => {
    const rows = await review([
      event("Joana escova", at("13:00")),
      event("Bia escova 11 90000-5502", at("15:00")),
    ]);
    const result = await run(rows, true);
    expect(result.ok).toBe(true);
    const list = await imported();
    expect(list.map((a) => a.whatsappReminder)).toEqual([false, true]);
  });

  it("leaves reminders off when not asked", async () => {
    const rows = await review([event("Bia escova 11 90000-5502", at("15:00"))]);
    await run(rows, false);
    const list = await imported();
    expect(list.map((a) => a.whatsappReminder)).toEqual([false]);
  });

  it("returns a row that conflicts meanwhile in failed and keeps the rest", async () => {
    const rows = await review([
      event("Joana escova", at("13:00")),
      event("Bia escova", at("15:00")),
    ]);
    const other = await createPatient("Outra Pessoa");
    await db.insert(appointments).values({
      clinicId,
      patientId: other,
      serviceId: escovaId,
      professionalId,
      serviceName: "Escova",
      serviceDurationMinutes: 60,
      startsAt: at("13:30"),
      endsAt: at("14:30"),
      occupiedFrom: at("13:30"),
      occupiedUntil: at("14:30"),
      status: "confirmed",
      source: "admin",
      confirmedAt: NOW,
    });
    const result = await run(rows);
    if (!result.ok) throw new Error(result.formError);
    expect(result.imported).toBe(1);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]).toMatchObject({
      uid: rows[0]!.uid,
      problem: "conflict",
      checked: false,
    });
    const list = await imported();
    expect(list.map((a) => a.importUid)).toEqual([null, rows[1]!.uid]);
  });

  it("returns already_imported for a uid imported by a concurrent run", async () => {
    const rows = await review([event("Joana escova", at("13:00"))]);
    const results = await Promise.all([run(rows), run(rows)]);
    const oks = results.map((r) => {
      if (!r.ok) throw new Error(r.formError);
      return r;
    });
    expect(oks.map((r) => r.imported).sort()).toEqual([0, 1]);
    const loser = oks.find((r) => r.imported === 0)!;
    expect(loser.failed).toHaveLength(1);
    expect(loser.failed[0]!.problem).toBe("already_imported");
    expect(await imported()).toHaveLength(1);
    // The losing run creates no patient either.
    const list = await db
      .select()
      .from(patients)
      .where(eq(patients.clinicId, clinicId));
    expect(list).toHaveLength(1);
  });

  it("returns already_imported for a uid repeated in the same run", async () => {
    const [first, second] = await review([
      event("Joana escova", at("13:00")),
      event("Bia escova", at("15:00")),
    ]);
    const result = await run([first!, { ...second!, uid: first!.uid }]);
    if (!result.ok) throw new Error(result.formError);
    expect(result.imported).toBe(1);
    expect(result.failed).toMatchObject([{ problem: "already_imported" }]);
    // The failed row rolled back her patient too.
    const list = await db
      .select({ name: patients.name })
      .from(patients)
      .where(eq(patients.clinicId, clinicId));
    expect(list.map((p) => p.name)).toEqual(["Joana"]);
  });

  it("writes no patient data to audit_logs", async () => {
    const rows = await review([
      event("Joana escova 11 90000-5502", at("13:00")),
    ]);
    const result = await run(rows, true);
    if (!result.ok) throw new Error(result.formError);
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.clinicId, clinicId));
    expect(logs.map((l) => l.action).sort()).toEqual([
      "agenda.imported",
      "appointment.imported",
    ]);
    const summary = logs.find((l) => l.action === "agenda.imported")!;
    expect(summary).toMatchObject({
      entityId: result.importId,
      actorUserId: ownerId,
      changes: { imported: 1, newPatients: 1, withoutPhone: 0, skipped: 0 },
    });
    const text = JSON.stringify(logs);
    expect(text).not.toContain("Joana");
    expect(text).not.toContain("90000");
    expect(text).not.toContain(rows[0]!.uid);
  });

  it("ignores unchecked rows and rows with a problem", async () => {
    const rows = await review([
      event("Joana escova", at("13:00")),
      event("Bia escova", at("15:00")),
      event("Ana", at("17:00")),
    ]);
    expect(rows[2]!.problem).toBe("missing_service");
    const result = await run([
      rows[0]!,
      { ...rows[1]!, checked: false },
      // A stale browser sending a row with a problem as checked.
      { ...rows[2]!, checked: true },
    ]);
    if (!result.ok) throw new Error(result.formError);
    expect(result).toMatchObject({ imported: 1, skipped: 2, failed: [] });
    const list = await imported();
    expect(list.map((a) => a.importUid)).toEqual([rows[0]!.uid]);
    const [row] = await db
      .select({ skipped: agendaImports.skippedCount })
      .from(agendaImports)
      .where(
        and(
          eq(agendaImports.clinicId, clinicId),
          eq(agendaImports.id, result.importId),
        ),
      );
    expect(row!.skipped).toBe(2);
  });

  it("refuses a professional who is not active in this clinic", async () => {
    const rows = await review([event("Joana escova", at("13:00"))]);
    const result = await importAgenda(
      clinicId,
      ownerId,
      { rows, professionalId: crypto.randomUUID(), reminders: false },
      NOW,
    );
    expect(result).toMatchObject({ ok: false });
    expect(await imported()).toHaveLength(0);
  });
});
