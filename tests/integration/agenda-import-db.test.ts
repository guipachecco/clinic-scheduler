import { and, eq, inArray, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { inClinic } from "@/db/client";
import { findPgError } from "@/db/errors";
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
import { registerClientPatient } from "@/modules/clients/context";

import { otherClinic } from "../helpers/clinic";

// Database rules of migration 0056 (importing a phone calendar): patients
// without phone, one appointment per imported event, and an online signup
// matched by name to a phone-less patient. In clinics of their own; every
// record is fictitious and the e-mails end in @importar-agenda.example.test.

const DOMAIN = "@importar-agenda.example.test";

let clinicId: string;
let secondClinicId: string;
let serviceId: string;
let ownerId: string;
let userSeq = 0;

async function createClient() {
  userSeq += 1;
  const [row] = await db
    .insert(users)
    .values({
      name: `Cliente ${userSeq}`,
      email: `cliente-${userSeq}${DOMAIN}`,
      role: "client",
      clinicId: null,
      emailVerified: true,
    })
    .returning({ id: users.id });
  return row!.id;
}

async function createPatient(values: {
  name: string;
  nameNormalized: string | null;
  phone: string | null;
  userId?: string;
}) {
  const [row] = await db
    .insert(patients)
    .values({ clinicId, ...values })
    .returning({ id: patients.id });
  return row!.id;
}

async function pendingOf(id: string) {
  const [row] = await db
    .select({ pendingLinkPatientId: patients.pendingLinkPatientId })
    .from(patients)
    .where(eq(patients.id, id));
  return row!;
}

async function register(name: string, phone: string) {
  const userId = await createClient();
  return registerClientPatient({ clinicId, userId, name, phone, email: null });
}

async function pgError(promise: Promise<unknown>) {
  return findPgError(
    await promise.then(
      () => undefined,
      (e: unknown) => e,
    ),
  );
}

let day = 0;
async function insertImported(patientId: string, importUid: string) {
  day += 1;
  const startsAt = new Date(Date.UTC(2035, 0, day, 13));
  const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
  return db.insert(appointments).values({
    clinicId,
    patientId,
    serviceId,
    serviceName: "Serviço fictício da importação",
    serviceDurationMinutes: 60,
    startsAt,
    endsAt,
    occupiedFrom: startsAt,
    occupiedUntil: endsAt,
    status: "confirmed",
    source: "admin",
    confirmedAt: startsAt,
    importUid,
  });
}

async function clearClinic(id: string) {
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, id));
  await db.delete(appointments).where(eq(appointments.clinicId, id));
  await db
    .delete(patients)
    .where(
      and(
        eq(patients.clinicId, id),
        sql`${patients.pendingLinkPatientId} is not null`,
      ),
    );
  await db.delete(patients).where(eq(patients.clinicId, id));
  await db.delete(agendaImports).where(eq(agendaImports.clinicId, id));
}

async function cleanup() {
  for (const id of [clinicId, secondClinicId].filter(Boolean)) {
    await clearClinic(id);
  }
  const ids = (
    await db
      .select({ id: users.id })
      .from(users)
      .where(like(users.email, `%${DOMAIN}`))
  ).map((row) => row.id);
  if (ids.length > 0) {
    await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
}

beforeAll(async () => {
  clinicId = await otherClinic("clinica-importar-agenda");
  secondClinicId = await otherClinic("clinica-importar-agenda-2");
  await cleanup();
  await db.delete(services).where(eq(services.clinicId, clinicId));
  await db
    .delete(serviceCategories)
    .where(eq(serviceCategories.clinicId, clinicId));
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId, name: "Categoria importação", slug: "categoria-imp" })
    .returning({ id: serviceCategories.id });
  const [service] = await db
    .insert(services)
    .values({
      clinicId,
      categoryId: category!.id,
      name: "Serviço fictício da importação",
      slug: "servico-importacao",
      durationMinutes: 60,
    })
    .returning({ id: services.id });
  serviceId = service!.id;
  const [owner] = await db
    .insert(users)
    .values({
      name: "Dona da Importação",
      email: `dona${DOMAIN}`,
      role: "admin",
      clinicId,
      emailVerified: true,
    })
    .returning({ id: users.id });
  ownerId = owner!.id;
});

beforeEach(async () => {
  await clearClinic(clinicId);
  await clearClinic(secondClinicId);
});

afterAll(async () => {
  await cleanup();
  await db.delete(services).where(eq(services.clinicId, clinicId));
  await db
    .delete(serviceCategories)
    .where(eq(serviceCategories.clinicId, clinicId));
  await endPools();
});

describe("patients without phone", () => {
  it("accepts a patient without phone", async () => {
    const id = await createPatient({
      name: "Joana Teste",
      nameNormalized: "joana teste",
      phone: null,
    });
    expect(id).toEqual(expect.any(String));
  });

  it("refuses a patient without name and without anonymization", async () => {
    const error = await pgError(
      createPatient({ name: "Sem Nome", nameNormalized: null, phone: null }),
    );
    expect(error).toMatchObject({ constraint: "patients_identity_check" });
  });
});

describe("imported appointments", () => {
  it("refuses the same import_uid twice in one clinic", async () => {
    const patientId = await createPatient({
      name: "Joana Teste",
      nameNormalized: "joana teste",
      phone: null,
    });
    await insertImported(patientId, "uid-1@icloud");
    const error = await pgError(insertImported(patientId, "uid-1@icloud"));
    expect(error).toMatchObject({ constraint: "appointments_import_uid_idx" });
  });
});

describe("online signup matched by name", () => {
  it("links an online signup to a phone-less patient with the same name", async () => {
    const existing = await createPatient({
      name: "Inês Souza",
      nameNormalized: "ines souza",
      phone: null,
    });
    const id = await register("Ines  Souza", "+5511900005601");
    const provisional = await pendingOf(id);
    expect(provisional.pendingLinkPatientId).toBe(existing);
  });

  it("prefers the phone match over the name match", async () => {
    await createPatient({
      name: "Inês Souza",
      nameNormalized: "ines souza",
      phone: null,
    });
    const byPhone = await createPatient({
      name: "Outra Pessoa",
      nameNormalized: "outra pessoa",
      phone: "+5511900005602",
    });
    const id = await register("Inês Souza", "+5511900005602");
    expect((await pendingOf(id)).pendingLinkPatientId).toBe(byPhone);
  });

  it("does not link to a phone-less patient that already has an account", async () => {
    await createPatient({
      name: "Inês Souza",
      nameNormalized: "ines souza",
      phone: null,
      userId: await createClient(),
    });
    const id = await register("Inês Souza", "+5511900005603");
    expect((await pendingOf(id)).pendingLinkPatientId).toBeNull();
  });
});

describe("agenda_imports", () => {
  it("panel role sees only its clinic's agenda_imports", async () => {
    const undoUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const [mine] = await db
      .insert(agendaImports)
      .values({ clinicId, createdByUserId: ownerId, undoUntil })
      .returning({ id: agendaImports.id });
    await db
      .insert(agendaImports)
      .values({
        clinicId: secondClinicId,
        createdByUserId: ownerId,
        undoUntil,
      });
    const seen = await inClinic(clinicId, (tx) =>
      tx.select({ id: agendaImports.id }).from(agendaImports),
    );
    expect(seen).toEqual([{ id: mine!.id }]);
  });
});
