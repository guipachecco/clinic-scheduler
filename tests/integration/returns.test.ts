import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  appointmentServices,
  appointments,
  auditLogs,
  patients,
  quotes,
  returnContacts,
  saleItems,
  sales,
  saleSessions,
  serviceCategories,
  services,
  users,
} from "@/db/schema";
import { anonymizePatient } from "@/modules/patients/patients";
import {
  listDueReturns,
  markReturnContacted,
  recoveredThisMonth,
} from "@/modules/patients/returns";

import { CLINIC, otherClinic } from "../helpers/clinic";

// "Retornos" (entrega E): who is due back, the clinic's call, and the month's
// estimated recovered value. In a clinic of its own; every record is
// fictitious.

const MINUTE = 60_000;
// Tuesday 2026-12-15, 10:00 in São Paulo: today is 15/12, the list reaches 22/12.
const NOW = new Date("2026-12-15T13:00:00Z");
// 14:00 in São Paulo on the given day.
const at = (day: string) => new Date(`${day}T17:00:00Z`);

let clinicId: string;
let actorId: string;
let returnServiceId: string; // return after 30 days, R$ 150,00
let plainServiceId: string; // no return, R$ 50,00
let phoneSeq = 0;

async function createPatient(
  values: Partial<typeof patients.$inferInsert> = {},
) {
  phoneSeq += 1;
  const name = values.name ?? `Paciente Retorno ${phoneSeq}`;
  const [row] = await db
    .insert(patients)
    .values({
      clinicId,
      name,
      nameNormalized: name.toLowerCase(),
      phone: `+55119000077${String(phoneSeq).padStart(2, "0")}`,
      ...values,
    })
    .returning({ id: patients.id });
  return row!.id;
}

async function visit(
  patientId: string,
  day: string,
  values: Partial<typeof appointments.$inferInsert> = {},
) {
  const startsAt = values.startsAt ?? at(day);
  const endsAt = new Date(startsAt.getTime() + 60 * MINUTE);
  const [row] = await db
    .insert(appointments)
    .values({
      clinicId,
      patientId,
      serviceId: returnServiceId,
      serviceName: "Toxina fictícia",
      serviceDurationMinutes: 60,
      startsAt,
      endsAt,
      occupiedFrom: startsAt,
      occupiedUntil: endsAt,
      status: "completed",
      source: "admin",
      ...values,
    })
    .returning({ id: appointments.id });
  return row!.id;
}

async function contact(patientId: string, day: string) {
  await db
    .insert(returnContacts)
    .values({ clinicId, patientId, contactedAt: at(day) });
}

const actor = () => ({ userId: actorId, isRoot: false });

beforeAll(async () => {
  clinicId = await otherClinic("clinica-retornos-teste");
});

beforeEach(async () => {
  await db.delete(saleSessions).where(eq(saleSessions.clinicId, clinicId));
  await db.delete(saleItems).where(eq(saleItems.clinicId, clinicId));
  await db.delete(sales).where(eq(sales.clinicId, clinicId));
  await db.delete(quotes).where(eq(quotes.clinicId, clinicId));
  await db.delete(appointments).where(eq(appointments.clinicId, clinicId));
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, clinicId));
  await db.delete(patients).where(eq(patients.clinicId, clinicId));
  await db.delete(services).where(eq(services.clinicId, clinicId));
  await db
    .delete(serviceCategories)
    .where(eq(serviceCategories.clinicId, clinicId));
  await db.delete(users).where(eq(users.email, "retornos@example.test"));

  const [user] = await db
    .insert(users)
    .values({
      name: "Admin Retornos",
      email: "retornos@example.test",
      role: "admin",
      clinicId,
    })
    .returning({ id: users.id });
  actorId = user!.id;
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId, name: "Categoria fictícia", slug: "categoria-ret" })
    .returning({ id: serviceCategories.id });
  const [withReturn, plain] = await db
    .insert(services)
    .values([
      {
        clinicId,
        categoryId: category!.id,
        name: "Toxina fictícia",
        slug: "toxina-ficticia",
        durationMinutes: 60,
        priceCents: 15000,
        returnAfterDays: 30,
      },
      {
        clinicId,
        categoryId: category!.id,
        name: "Limpeza fictícia",
        slug: "limpeza-ficticia",
        durationMinutes: 60,
        priceCents: 5000,
      },
    ])
    .returning({ id: services.id });
  returnServiceId = withReturn!.id;
  plainServiceId = plain!.id;
});

afterAll(endPools);

describe("listDueReturns", () => {
  it("lists returns due up to 7 days ahead, the oldest first", async () => {
    const soon = await createPatient();
    const late = await createPatient();
    const notYet = await createPatient();
    await visit(soon, "2026-11-20"); // due 20/12
    await visit(late, "2026-11-01"); // due 01/12
    await visit(notYet, "2026-11-25"); // due 25/12

    const items = await listDueReturns(clinicId, NOW);
    expect(items.map((i) => [i.patientId, i.dueOn])).toEqual([
      [late, "2026-12-01"],
      [soon, "2026-12-20"],
    ]);
    expect(items[0]).toMatchObject({
      serviceName: "Toxina fictícia",
      lastVisitAt: at("2026-11-01"),
      lastContactAt: null,
    });
  });

  it("leaves out a booking ahead, no contact, anonymized, came back, no return", async () => {
    const booked = await createPatient();
    await visit(booked, "2026-11-01");
    await visit(booked, "2026-12-20", { status: "confirmed" });

    const refused = await createPatient({ noReturnContact: true });
    await visit(refused, "2026-11-01");

    const anonymized = await createPatient();
    await visit(anonymized, "2026-11-01");
    expect(await anonymizePatient(clinicId, anonymized, actorId)).toEqual({
      ok: true,
    });

    const cameBack = await createPatient();
    await visit(cameBack, "2026-11-01");
    await visit(cameBack, "2026-12-10", {
      serviceId: plainServiceId,
      serviceName: "Limpeza fictícia",
    });

    const noReturn = await createPatient();
    await visit(noReturn, "2026-11-01", {
      serviceId: plainServiceId,
      serviceName: "Limpeza fictícia",
    });

    expect(await listDueReturns(clinicId, NOW)).toEqual([]);
  });

  it("shows the last contact", async () => {
    const id = await createPatient();
    await visit(id, "2026-11-01");
    await contact(id, "2026-12-01");
    expect(await markReturnContacted(clinicId, id, actor(), NOW)).toBe(true);

    const [item] = await listDueReturns(clinicId, NOW);
    expect(item?.lastContactAt).toEqual(NOW);
  });

  it("another clinic sees nothing", async () => {
    const id = await createPatient();
    await visit(id, "2026-11-01");
    expect(await listDueReturns(CLINIC, NOW)).toEqual([]);
  });
});

describe("markReturnContacted", () => {
  it("records the contact and logs only ids and times", async () => {
    const id = await createPatient();
    expect(await markReturnContacted(clinicId, id, actor(), NOW)).toBe(true);

    const rows = await db
      .select()
      .from(returnContacts)
      .where(eq(returnContacts.patientId, id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      contactedAt: NOW,
      createdByUserId: actorId,
    });
    const [log] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.clinicId, clinicId),
          eq(auditLogs.action, "patient.return_contacted"),
        ),
      );
    expect(log).toMatchObject({ entityType: "patient", entityId: id });
  });

  it("refuses root, no contact, anonymized and another clinic", async () => {
    const id = await createPatient();
    const refused = await createPatient({ noReturnContact: true });
    const anonymized = await createPatient();
    await anonymizePatient(clinicId, anonymized, actorId);

    expect(
      await markReturnContacted(
        clinicId,
        id,
        { userId: actorId, isRoot: true },
        NOW,
      ),
    ).toBe(false);
    expect(await markReturnContacted(clinicId, refused, actor(), NOW)).toBe(
      false,
    );
    expect(await markReturnContacted(clinicId, anonymized, actor(), NOW)).toBe(
      false,
    );
    expect(await markReturnContacted(CLINIC, id, actor(), NOW)).toBe(false);

    const rows = await db
      .select()
      .from(returnContacts)
      .where(eq(returnContacts.clinicId, clinicId));
    expect(rows).toEqual([]);
  });

  it("anonymizing erases her contacts", async () => {
    const id = await createPatient();
    await contact(id, "2026-12-01");
    expect(await anonymizePatient(clinicId, id, actorId)).toEqual({
      ok: true,
    });
    const rows = await db
      .select()
      .from(returnContacts)
      .where(eq(returnContacts.patientId, id));
    expect(rows).toEqual([]);
  });
});

describe("recoveredThisMonth", () => {
  // Called on 01/12, booked on 03/12, done on 10/12.
  async function recovered(
    values: Partial<typeof appointments.$inferInsert> = {},
  ) {
    const id = await createPatient();
    await contact(id, "2026-12-01");
    const appointmentId = await visit(id, "2026-12-10", {
      createdAt: at("2026-12-03"),
      ...values,
    });
    return { patientId: id, appointmentId };
  }

  it("sums the price of a visit booked after the call", async () => {
    await recovered();
    expect(await recoveredThisMonth(clinicId, NOW)).toEqual({
      cents: 15000,
      count: 1,
    });
  });

  it("counts a visit once, however many calls", async () => {
    const { patientId } = await recovered();
    await contact(patientId, "2026-11-28");
    await contact(patientId, "2026-12-02");
    expect(await recoveredThisMonth(clinicId, NOW)).toEqual({
      cents: 15000,
      count: 1,
    });
  });

  it("adds the extra procedures", async () => {
    const { appointmentId } = await recovered();
    await db.insert(appointmentServices).values({
      clinicId,
      appointmentId,
      serviceId: plainServiceId,
      serviceName: "Limpeza fictícia",
      serviceDurationMinutes: 60,
      position: 1,
    });
    expect(await recoveredThisMonth(clinicId, NOW)).toEqual({
      cents: 20000,
      count: 1,
    });
  });

  it("a package session counts zero", async () => {
    const { patientId, appointmentId } = await recovered();
    const [quote] = await db
      .insert(quotes)
      .values({
        clinicId,
        number: 1,
        patientId,
        status: "approved",
        validUntil: "2026-12-31",
      })
      .returning({ id: quotes.id });
    const [sale] = await db
      .insert(sales)
      .values({
        clinicId,
        quoteId: quote!.id,
        patientId,
        paymentPlan: "upfront",
        totalCents: 60000,
      })
      .returning({ id: sales.id });
    const [item] = await db
      .insert(saleItems)
      .values({
        clinicId,
        saleId: sale!.id,
        serviceId: returnServiceId,
        serviceName: "Toxina fictícia",
        sessions: 4,
        totalCents: 60000,
      })
      .returning({ id: saleItems.id });
    await db
      .insert(saleSessions)
      .values({ clinicId, saleItemId: item!.id, appointmentId });

    expect(await recoveredThisMonth(clinicId, NOW)).toEqual({
      cents: 0,
      count: 1,
    });
  });

  it("a cancelled visit does not count", async () => {
    await recovered({
      status: "cancelled",
      cancelledAt: at("2026-12-09"),
      cancelledBy: "patient",
    });
    expect(await recoveredThisMonth(clinicId, NOW)).toEqual({
      cents: 0,
      count: 0,
    });
  });

  it("a visit booked before the call does not count", async () => {
    await recovered({ createdAt: at("2026-11-30") });
    expect(await recoveredThisMonth(clinicId, NOW)).toEqual({
      cents: 0,
      count: 0,
    });
  });

  it("a call more than 30 days before the booking does not count", async () => {
    const id = await createPatient();
    await contact(id, "2026-11-02");
    await visit(id, "2026-12-10", { createdAt: at("2026-12-03") });
    expect(await recoveredThisMonth(clinicId, NOW)).toEqual({
      cents: 0,
      count: 0,
    });
  });

  it("a visit of another month does not count", async () => {
    const id = await createPatient();
    await contact(id, "2026-11-05");
    await visit(id, "2026-11-20", { createdAt: at("2026-11-10") });
    expect(await recoveredThisMonth(clinicId, NOW)).toEqual({
      cents: 0,
      count: 0,
    });
  });
});
