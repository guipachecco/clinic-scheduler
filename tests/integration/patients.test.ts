import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  anamneses,
  appointments,
  auditLogs,
  patients,
  serviceCategories,
  services,
  users,
} from "@/db/schema";
import {
  patientFormSchema,
  type PatientFormValues,
} from "@/modules/patients/fields";
import {
  ANONYMIZED_NAME,
  anonymizePatient,
  createPatient,
  enableUpcomingReminders,
  getPatient,
  listBirthdays,
  listLapsedPatients,
  type PatientCursor,
  searchPatients,
  updatePatient,
} from "@/modules/patients/patients";

import { CLINIC, otherClinic } from "../helpers/clinic";

// Every record here is fictitious and exists only during the test.

let actorId: string;
let serviceId: string;

function form(
  overrides: Record<string, string | boolean> = {},
): PatientFormValues {
  return patientFormSchema.parse({
    name: "Maria Fictícia",
    nickname: "Mari",
    cpf: "529.982.247-25",
    rg: "1234567",
    phone: "(48) 99999-1234",
    landlinePhone: "(48) 3333-1234",
    email: "maria@example.com",
    birthDate: "1990-05-10",
    gender: "female",
    referralSource: "referral",
    referredBy: "Ana Fictícia",
    notes: "Prefere horário da manhã.",
    ...overrides,
  });
}

async function created(overrides: Record<string, string> = {}) {
  const result = await createPatient(CLINIC, form(overrides), actorId);
  if (!result.ok) throw new Error("expected create to succeed");
  return result.id;
}

async function addAppointment(
  patientId: string,
  startsAt: Date,
  status: "requested" | "confirmed" | "cancelled" | "completed",
) {
  const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
  await db.insert(appointments).values({
    clinicId: CLINIC,
    patientId,
    serviceId,
    serviceName: "Serviço fictício",
    serviceDurationMinutes: 60,
    startsAt,
    endsAt,
    occupiedFrom: startsAt,
    occupiedUntil: endsAt,
    source: "online",
    status,
    ...(status === "cancelled"
      ? { cancelledAt: new Date(), cancelledBy: "patient" as const }
      : {}),
    ...(status === "confirmed" ? { confirmedAt: new Date() } : {}),
  });
}

beforeEach(async () => {
  await db.execute(
    sql`truncate table audit_logs, appointments, patients, services, service_categories, users cascade`,
  );
  const [user] = await db
    .insert(users)
    .values({
      name: "Admin Fictício",
      email: "admin@example.com",
      role: "admin",
      clinicId: CLINIC,
    })
    .returning();
  actorId = user!.id;
  const [category] = await db
    .insert(serviceCategories)
    .values({
      clinicId: CLINIC,
      name: "Categoria fictícia",
      slug: "categoria-ficticia",
    })
    .returning();
  const [service] = await db
    .insert(services)
    .values({
      clinicId: CLINIC,
      categoryId: category!.id,
      name: "Serviço fictício",
      slug: "servico-ficticio",
      durationMinutes: 60,
    })
    .returning();
  serviceId = service!.id;
});

afterAll(async () => {
  await endPools();
});

describe("createPatient / getPatient", () => {
  it("round-trips every field", async () => {
    const id = await created();
    const record = await getPatient(CLINIC, id);
    expect(record).toMatchObject({
      id,
      name: "Maria Fictícia",
      nickname: "Mari",
      cpf: "52998224725",
      rg: "1234567",
      phone: "+5548999991234",
      landlinePhone: "+554833331234",
      email: "maria@example.com",
      birthDate: "1990-05-10",
      gender: "female",
      referralSource: "referral",
      referredBy: "Ana Fictícia",
      notes: "Prefere horário da manhã.",
    });
  });

  it("returns null for a missing id and a non-UUID id", async () => {
    expect(
      await getPatient(CLINIC, "00000000-0000-4000-8000-000000000000"),
    ).toBeNull();
    expect(await getPatient(CLINIC, "not-a-uuid")).toBeNull();
  });

  it("anonymizing deletes the anamneses", async () => {
    const id = await created();
    await db.insert(anamneses).values([
      {
        clinicId: CLINIC,
        patientId: id,
        template: "integrativa-ads-v1",
        takenOn: "2026-11-01",
      },
      {
        clinicId: CLINIC,
        patientId: id,
        template: "integrativa-ads-v1",
        takenOn: "2026-11-10",
      },
    ]);
    expect(await anonymizePatient(CLINIC, id, actorId)).toEqual({ ok: true });
    const left = await db
      .select({ id: anamneses.id })
      .from(anamneses)
      .where(eq(anamneses.patientId, id));
    expect(left).toHaveLength(0);
  });

  it("returns an anonymized patient with anonymizedAt set", async () => {
    const id = await created();
    expect((await getPatient(CLINIC, id))?.anonymizedAt).toBeNull();
    await anonymizePatient(CLINIC, id, actorId);
    const record = await getPatient(CLINIC, id);
    expect(record?.name).toBe(ANONYMIZED_NAME);
    expect(record?.anonymizedAt).toBeInstanceOf(Date);
    expect(record?.cpf).toBeNull();
    expect(record?.phone).toBeNull();
  });

  it("writes one patient.created audit row with no input values", async () => {
    const id = await created();
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "patient.created",
      entityType: "patient",
      actorType: "admin",
      actorUserId: actorId,
    });
    const serialized = JSON.stringify(rows[0]!.changes ?? {});
    for (const value of [
      "Maria",
      "Mari",
      "52998224725",
      "99999",
      "example.com",
      "1990",
    ]) {
      expect(serialized).not.toContain(value);
    }
  });

  it("reports a duplicate CPF with the existing patient", async () => {
    const existing = await created();
    const result = await createPatient(
      CLINIC,
      form({ name: "Outra Pessoa", phone: "(48) 98888-0000" }),
      actorId,
    );
    expect(result).toEqual({
      ok: false,
      fieldErrors: { cpf: expect.any(String) },
      existingPatientId: existing,
    });
  });

  it("reports a duplicate phone and name with the existing patient", async () => {
    const existing = await created();
    const result = await createPatient(CLINIC, form({ cpf: "" }), actorId);
    expect(result).toEqual({
      ok: false,
      fieldErrors: { phone: expect.any(String) },
      existingPatientId: existing,
    });
  });

  it("lets exactly one of two concurrent creates with the same CPF win", async () => {
    const results = await Promise.all([
      createPatient(
        CLINIC,
        form({ name: "Primeira Pessoa", phone: "(48) 97777-0001" }),
        actorId,
      ),
      createPatient(
        CLINIC,
        form({ name: "Segunda Pessoa", phone: "(48) 97777-0002" }),
        actorId,
      ),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const failed = results.find((r) => !r.ok);
    expect(failed).toMatchObject({
      ok: false,
      fieldErrors: { cpf: expect.any(String) },
    });
    const [row] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(patients);
    expect(row?.total).toBe(1);
  });
});

describe("patients without phone", () => {
  const now = new Date();
  const day = (n: number) => new Date(now.getTime() + n * 86_400_000);

  it("creates a patient without phone and skips the phone conflict check", async () => {
    const first = await createPatient(
      CLINIC,
      form({ phone: "", cpf: "" }),
      actorId,
    );
    const second = await createPatient(
      CLINIC,
      form({ phone: "", cpf: "" }),
      actorId,
    );
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok)
      expect((await getPatient(CLINIC, first.id))?.phone).toBeNull();
  });

  it("offers reminders when the phone is filled for the first time", async () => {
    const id = await created({ phone: "" });
    await addAppointment(id, day(1), "confirmed");
    await addAppointment(id, day(2), "confirmed");
    await addAppointment(id, day(3), "requested");
    await addAppointment(id, day(-2), "confirmed");
    const result = await updatePatient(CLINIC, id, form(), actorId);
    expect(result).toMatchObject({ ok: true, remindersOffer: 2 });
    expect(await enableUpcomingReminders(CLINIC, id, actorId, now)).toBe(2);
    const rows = await db
      .select({ r: appointments.whatsappReminder, s: appointments.startsAt })
      .from(appointments)
      .where(eq(appointments.patientId, id));
    expect(rows.filter((row) => row.r)).toHaveLength(2);
    const logs = await db
      .select({ changes: auditLogs.changes })
      .from(auditLogs)
      .where(eq(auditLogs.action, "patient.reminders_enabled"));
    expect(logs).toEqual([{ changes: { appointments: 2 } }]);
  });

  it("enables nothing for a patient without phone", async () => {
    const id = await created({ phone: "" });
    await addAppointment(id, day(1), "confirmed");
    expect(await enableUpcomingReminders(CLINIC, id, actorId, now)).toBe(0);
  });
});

describe("updatePatient", () => {
  it("audits exactly the changed field names", async () => {
    const id = await created();
    const result = await updatePatient(
      CLINIC,
      id,
      form({ nickname: "Mara", notes: "Outra observação." }),
      actorId,
    );
    expect(result).toEqual({ ok: true, id });
    const [row] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, id),
          eq(auditLogs.action, "patient.updated"),
        ),
      );
    expect(row).toMatchObject({
      entityType: "patient",
      actorType: "admin",
      actorUserId: actorId,
    });
    expect((row!.changes as { fields: string[] }).fields.sort()).toEqual([
      "nickname",
      "notes",
    ]);
    expect((await getPatient(CLINIC, id))?.nickname).toBe("Mara");
  });

  it("saves the no-return-contact choice", async () => {
    const id = await created();
    expect((await getPatient(CLINIC, id))?.noReturnContact).toBe(false);
    await updatePatient(CLINIC, id, form({ noReturnContact: true }), actorId);
    expect((await getPatient(CLINIC, id))?.noReturnContact).toBe(true);
  });

  it("keeps the name search in step with a rename", async () => {
    const id = await created();
    await updatePatient(CLINIC, id, form({ name: "Joana Nova" }), actorId);
    expect(
      (await searchPatients(CLINIC, { term: "joana" })).items.map((i) => i.id),
    ).toEqual([id]);
    expect(
      (await searchPatients(CLINIC, { term: "maria" })).items,
    ).toHaveLength(0);
  });

  it("reports a CPF that belongs to another patient", async () => {
    const other = await created();
    const id = await created({
      name: "Terceira Pessoa",
      cpf: "",
      phone: "(48) 96666-0000",
    });
    const result = await updatePatient(
      CLINIC,
      id,
      form({ name: "Terceira Pessoa", phone: "(48) 96666-0000" }),
      actorId,
    );
    expect(result).toEqual({
      ok: false,
      fieldErrors: { cpf: expect.any(String) },
      existingPatientId: other,
    });
  });

  it("refuses a missing or anonymized patient without writing", async () => {
    const missing = await updatePatient(
      CLINIC,
      "00000000-0000-4000-8000-000000000000",
      form(),
      actorId,
    );
    expect(missing).toEqual({ ok: false, fieldErrors: {} });
    const id = await created();
    await anonymizePatient(CLINIC, id, actorId);
    expect(
      await updatePatient(CLINIC, id, form({ name: "Outro Nome" }), actorId),
    ).toEqual({
      ok: false,
      fieldErrors: {},
    });
    const [row] = await db.select().from(patients).where(eq(patients.id, id));
    expect(row?.name).toBe("Paciente anonimizado");
  });
});

describe("searchPatients", () => {
  it("finds by an accent-insensitive name substring", async () => {
    const id = await created({
      name: "Márcia da Silva",
      nickname: "",
      cpf: "",
    });
    await created({
      name: "Outro Nome",
      nickname: "",
      cpf: "",
      phone: "(48) 98888-0000",
    });
    const { items } = await searchPatients(CLINIC, { term: "MARCIA" });
    expect(items.map((i) => i.id)).toEqual([id]);
    expect(items[0]).toEqual({
      id,
      name: "Márcia da Silva",
      nickname: null,
      phone: "+5548999991234",
      birthDate: "1990-05-10",
      anonymizedAt: null,
      photoId: null,
      nextAt: null,
      lastAt: null,
    });
  });

  it("finds by nickname, ignoring accents", async () => {
    const id = await created({ nickname: "Zezé" });
    expect(
      (await searchPatients(CLINIC, { term: "zeze" })).items.map((i) => i.id),
    ).toEqual([id]);
  });

  it("brings the next booking and the latest completed visit", async () => {
    const day = 24 * 60 * 60_000;
    const at = (days: number) => new Date(Date.now() + days * day);
    const id = await created();
    await addAppointment(id, at(-20), "completed");
    const last = at(-10);
    await addAppointment(id, last, "completed");
    await addAppointment(id, at(-5), "cancelled");
    await addAppointment(id, at(3), "cancelled");
    const next = at(6);
    await addAppointment(id, next, "requested");
    await addAppointment(id, at(9), "confirmed");
    const { items } = await searchPatients(CLINIC, { term: "" });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id, nextAt: next, lastAt: last });
  });

  it("finds a nickname with repeated inner spaces", async () => {
    const id = await created({ nickname: "Zé  Maria" });
    expect(
      (await searchPatients(CLINIC, { term: "ze maria" })).items.map(
        (i) => i.id,
      ),
    ).toEqual([id]);
  });

  it("finds by phone when the term starts with +", async () => {
    const id = await created();
    expect(
      (await searchPatients(CLINIC, { term: "+55 48 9" })).items.map(
        (i) => i.id,
      ),
    ).toEqual([id]);
  });

  it("finds by the last 4 phone digits and by a CPF prefix", async () => {
    const id = await created();
    expect(
      (await searchPatients(CLINIC, { term: "1234" })).items.map((i) => i.id),
    ).toEqual([id]);
    expect(
      (await searchPatients(CLINIC, { term: "529.982" })).items.map(
        (i) => i.id,
      ),
    ).toEqual([id]);
  });

  it("treats % and _ as plain characters", async () => {
    await created();
    expect((await searchPatients(CLINIC, { term: "%" })).items).toHaveLength(0);
    expect(
      (await searchPatients(CLINIC, { term: "m_ria" })).items,
    ).toHaveLength(0);
  });

  it("lists anonymized patients, sorted among the other names", async () => {
    const ana = await created({ name: "Ana", cpf: "" });
    const pedro = await created({
      name: "Pedro",
      cpf: "",
      phone: "(48) 98888-0001",
    });
    const zelia = await created({
      name: "Zélia",
      cpf: "",
      phone: "(48) 98888-0002",
    });
    const anon = await created({
      name: "Qualquer Nome",
      cpf: "",
      phone: "(48) 98888-0003",
    });
    await anonymizePatient(CLINIC, anon, actorId);
    const { items } = await searchPatients(CLINIC, {
      term: "",
      includeAnonymized: true,
    });
    expect(items.map((i) => i.id)).toEqual([ana, anon, pedro, zelia]);
    const row = items.find((i) => i.id === anon);
    expect(row).toMatchObject({
      name: ANONYMIZED_NAME,
      phone: null,
      birthDate: null,
    });
    expect(row?.anonymizedAt).toBeInstanceOf(Date);
  });

  it("finds anonymized patients by the name search only", async () => {
    const id = await created();
    await anonymizePatient(CLINIC, id, actorId);
    expect(
      (
        await searchPatients(CLINIC, {
          term: "anonimizado",
          includeAnonymized: true,
        })
      ).items.map((i) => i.id),
    ).toEqual([id]);
    expect(
      (
        await searchPatients(CLINIC, {
          term: "Paciente Anonimizado",
          includeAnonymized: true,
        })
      ).items,
    ).toHaveLength(1);
    expect(
      (await searchPatients(CLINIC, { term: "529982" })).items,
    ).toHaveLength(0);
  });

  it("hides anonymized patients unless asked for", async () => {
    const id = await created();
    await anonymizePatient(CLINIC, id, actorId);
    expect((await searchPatients(CLINIC, { term: "" })).items).toHaveLength(0);
    expect(
      (await searchPatients(CLINIC, { term: "anonimizado" })).items,
    ).toHaveLength(0);
    expect(
      (
        await searchPatients(CLINIC, { term: "", includeAnonymized: true })
      ).items.map((i) => i.id),
    ).toEqual([id]);
  });

  it("pages across the anonymized sort key with no overlap and no gaps", async () => {
    const anonymizedKey = "paciente anonimizado";
    await db.insert(patients).values(
      Array.from({ length: 60 }, (_, i) => {
        const n = String(i).padStart(2, "0");
        return {
          clinicId: CLINIC,
          name: `Paciente ${n}`,
          nameNormalized: `paciente ${n}`,
          phone: `+55489000000${n}`,
        };
      }),
    );
    await db.insert(patients).values(
      Array.from({ length: 8 }, () => ({
        clinicId: CLINIC,
        name: ANONYMIZED_NAME,
        nameNormalized: null,
        phone: null,
        anonymizedAt: new Date(),
      })),
    );
    const expected = await db.execute<{ id: string }>(
      sql`select id from patients order by coalesce(name_normalized, ${anonymizedKey}), id`,
    );
    const seen: string[] = [];
    let after: PatientCursor | undefined;
    let pages = 0;
    do {
      const page = await searchPatients(CLINIC, {
        term: "",
        after,
        includeAnonymized: true,
      });
      seen.push(...page.items.map((i) => i.id));
      after = page.next;
      pages += 1;
    } while (after);
    expect(pages).toBe(2);
    expect(seen).toEqual(expected.rows.map((r) => r.id));
    expect(new Set(seen).size).toBe(68);
  });

  it("continues correctly when the cursor is the anonymized sort key", async () => {
    await db.insert(patients).values(
      Array.from({ length: 49 }, (_, i) => {
        const n = String(i).padStart(2, "0");
        return {
          clinicId: CLINIC,
          name: `Aaa ${n}`,
          nameNormalized: `aaa ${n}`,
          phone: `+55489100000${n}`,
        };
      }),
    );
    await db.insert(patients).values(
      Array.from({ length: 5 }, () => ({
        clinicId: CLINIC,
        name: ANONYMIZED_NAME,
        nameNormalized: null,
        phone: null,
        anonymizedAt: new Date(),
      })),
    );
    const first = await searchPatients(CLINIC, {
      term: "",
      includeAnonymized: true,
    });
    expect(first.items).toHaveLength(50);
    expect(first.next?.nameNormalized).toBe("paciente anonimizado");
    const second = await searchPatients(CLINIC, {
      term: "",
      after: first.next,
      includeAnonymized: true,
    });
    expect(second.items).toHaveLength(4);
    expect(second.next).toBeUndefined();
    const ids = new Set([...first.items, ...second.items].map((i) => i.id));
    expect(ids.size).toBe(54);
  });

  it("pages by cursor, 50 at a time, with no overlap", async () => {
    const values = Array.from({ length: 55 }, (_, i) => {
      const n = String(i).padStart(2, "0");
      return {
        clinicId: CLINIC,
        name: `Paciente ${n}`,
        nameNormalized: `paciente ${n}`,
        phone: `+55489000000${n}`,
      };
    });
    await db.insert(patients).values(values);
    const first = await searchPatients(CLINIC, { term: "paciente" });
    expect(first.items).toHaveLength(50);
    expect(first.next).toBeDefined();
    const second = await searchPatients(CLINIC, {
      term: "paciente",
      after: first.next,
    });
    expect(second.items).toHaveLength(5);
    expect(second.next).toBeUndefined();
    const ids = new Set([...first.items, ...second.items].map((i) => i.id));
    expect(ids.size).toBe(55);
  });
});

describe("anonymizePatient", () => {
  it("clears every personal field and sets the label", async () => {
    const id = await created();
    expect(await anonymizePatient(CLINIC, id, actorId)).toEqual({ ok: true });
    const [row] = await db.select().from(patients).where(eq(patients.id, id));
    expect(row).toMatchObject({
      name: "Paciente anonimizado",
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
    });
    expect(row?.anonymizedAt).toBeInstanceOf(Date);
    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, id),
          eq(auditLogs.action, "patient.anonymized"),
        ),
      );
    expect(audit).toMatchObject({
      entityType: "patient",
      actorType: "admin",
      actorUserId: actorId,
    });
  });

  it("is refused with a future requested or confirmed appointment", async () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60_000);
    const a = await created();
    await addAppointment(a, future, "confirmed");
    expect(await anonymizePatient(CLINIC, a, actorId)).toEqual({
      ok: false,
      reason: "has_future_appointments",
    });
    const b = await created({
      name: "Outra Pessoa",
      cpf: "",
      phone: "(48) 98888-0000",
    });
    await addAppointment(
      b,
      new Date(future.getTime() + 3 * 60 * 60_000),
      "requested",
    );
    expect(await anonymizePatient(CLINIC, b, actorId)).toEqual({
      ok: false,
      reason: "has_future_appointments",
    });
    expect((await getPatient(CLINIC, a))?.name).toBe("Maria Fictícia");
  });

  it("is allowed with a past or cancelled appointment", async () => {
    const past = new Date(Date.now() - 7 * 24 * 60 * 60_000);
    const future = new Date(Date.now() + 7 * 24 * 60 * 60_000);
    const a = await created();
    await addAppointment(a, past, "completed");
    await addAppointment(a, future, "cancelled");
    expect(await anonymizePatient(CLINIC, a, actorId)).toEqual({ ok: true });
  });

  it("returns not_found for a missing patient", async () => {
    expect(
      await anonymizePatient(
        CLINIC,
        "00000000-0000-4000-8000-000000000000",
        actorId,
      ),
    ).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("listBirthdays", () => {
  // 22:00 on Nov 16 in São Paulo, already Nov 17 in UTC.
  const now = new Date("2026-11-17T01:00:00Z");

  it("lists only today's birthdays, alphabetically, with the age", async () => {
    await created({
      name: "Zélia Fictícia",
      phone: "(48) 99999-0001",
      cpf: "",
      birthDate: "1992-11-16",
    });
    await created({
      name: "Ana Fictícia",
      phone: "(48) 99999-0002",
      cpf: "",
      birthDate: "2000-11-16",
    });
    await created({
      name: "Bia Fictícia",
      phone: "(48) 99999-0003",
      cpf: "",
      birthDate: "1990-11-17",
    });
    const result = await listBirthdays(CLINIC, now);
    expect(result.date).toBe("2026-11-16");
    expect(result.items.map((i) => [i.name, i.age])).toEqual([
      ["Ana Fictícia", 26],
      ["Zélia Fictícia", 34],
    ]);
    expect(result.items[0]).toMatchObject({
      nickname: "Mari",
      phone: "+5548999990002",
    });
  });

  it("skips anonymized (birth date cleared), provisional and undated patients", async () => {
    // patients_anonymized_check forces birth_date to null on anonymized rows,
    // so this row is already out by date; the anonymized_at filter is a second
    // guard that the database makes impossible to exercise directly.
    const anonymized = await created({
      phone: "(48) 99999-0001",
      cpf: "",
      birthDate: "1992-11-16",
    });
    await anonymizePatient(CLINIC, anonymized, actorId);
    const original = await created({
      phone: "(48) 99999-0002",
      cpf: "",
      birthDate: "1990-01-01",
    });
    await db.insert(patients).values({
      clinicId: CLINIC,
      name: "Provisória Fictícia",
      nameNormalized: "provisoria ficticia",
      phone: "+5548999990002",
      birthDate: "1992-11-16",
      pendingLinkPatientId: original,
    });
    await db.insert(patients).values({
      clinicId: CLINIC,
      name: "Sem Data Fictícia",
      nameNormalized: "sem data ficticia",
      phone: "+5548999990003",
    });
    expect((await listBirthdays(CLINIC, now)).items).toEqual([]);
  });

  it("lists a Feb 29 birth on Feb 28 of a non-leap year only", async () => {
    await created({
      phone: "(48) 99999-0001",
      cpf: "",
      birthDate: "2000-02-29",
    });
    // 22:00 on Feb 28 in São Paulo.
    const nonLeap = await listBirthdays(
      CLINIC,
      new Date("2027-03-01T01:00:00Z"),
    );
    expect(nonLeap.date).toBe("2027-02-28");
    expect(nonLeap.items.map((i) => i.age)).toEqual([27]);
    const leap = await listBirthdays(CLINIC, new Date("2028-02-29T01:00:00Z"));
    expect(leap.date).toBe("2028-02-28");
    expect(leap.items).toEqual([]);
  });

  it("does not list another clinic's patients", async () => {
    const other = await otherClinic();
    await db.insert(patients).values({
      clinicId: other,
      name: "Outra Fictícia",
      nameNormalized: "outra ficticia",
      phone: "+5548999990009",
      birthDate: "1992-11-16",
    });
    expect((await listBirthdays(CLINIC, now)).items).toEqual([]);
  });
});

describe("listLapsedPatients", () => {
  const now = new Date("2026-11-04T12:00:00Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

  it("lists who last came long ago and has nothing booked ahead", async () => {
    const gone = await created({ name: "Ana Sumida", cpf: "" });
    await addAppointment(gone, daysAgo(120), "completed");
    await addAppointment(gone, daysAgo(70), "completed");
    await addAppointment(gone, daysAgo(10), "cancelled");

    const recent = await created({ name: "Bia Recente", cpf: "" });
    await addAppointment(recent, daysAgo(20), "completed");

    const booked = await created({ name: "Cris Marcada", cpf: "" });
    await addAppointment(booked, daysAgo(90), "completed");
    await addAppointment(
      booked,
      new Date(now.getTime() + 86_400_000),
      "confirmed",
    );

    const never = await created({ name: "Duda Nunca", cpf: "" });
    await addAppointment(never, daysAgo(90), "cancelled");

    const items = await listLapsedPatients(CLINIC, 60, now);
    expect(items.map((item) => item.id)).toEqual([gone]);
    expect(items[0]!.lastVisitAt).toEqual(daysAgo(70));
    expect(await listLapsedPatients(CLINIC, 90, now)).toEqual([]);
  });
});
