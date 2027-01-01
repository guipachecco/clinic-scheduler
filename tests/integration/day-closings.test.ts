import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";

import { inClinic } from "@/db/client";
import { db, endPools } from "@/db/owner";
import {
  appointments,
  dayClosings,
  patients,
  paymentMethods,
  receipts,
  serviceCategories,
  services,
  users,
} from "@/db/schema";
import { closeDay, getDayClosing } from "@/modules/dashboard/day-closings";
import { clientsWithNextVisit } from "@/modules/dashboard/dashboard";

import { otherClinic } from "../helpers/clinic";

// "Ponto final do dia", in clinics of their own. Every record is fictitious.

const EMAIL = "dona-ponto-final@example.com";
const DAY = "2027-01-22";
const NOW = new Date(`${DAY}T19:00:00-03:00`);
let clinicId: string;
let otherId: string;
let patientId: string;
let serviceId: string;
let userId: string;

async function wipe() {
  for (const id of [clinicId, otherId]) {
    await db.delete(dayClosings).where(eq(dayClosings.clinicId, id));
    await db.delete(receipts).where(eq(receipts.clinicId, id));
    await db.delete(appointments).where(eq(appointments.clinicId, id));
    await db.delete(services).where(eq(services.clinicId, id));
    await db
      .delete(serviceCategories)
      .where(eq(serviceCategories.clinicId, id));
    await db.delete(patients).where(eq(patients.clinicId, id));
    await db.delete(paymentMethods).where(eq(paymentMethods.clinicId, id));
  }
  await db.delete(users).where(eq(users.email, EMAIL));
}

beforeAll(async () => {
  clinicId = await otherClinic("ponto-final-teste");
  otherId = await otherClinic("ponto-final-outra");
  await wipe();
  const [user] = await db
    .insert(users)
    .values({ name: "Dona Fictícia", email: EMAIL, role: "admin", clinicId })
    .returning({ id: users.id });
  userId = user!.id;
  const [patient] = await db
    .insert(patients)
    .values({
      clinicId,
      name: "Ana Fictícia",
      nameNormalized: "ana ficticia",
      phone: "+5511900008801",
    })
    .returning({ id: patients.id });
  patientId = patient!.id;
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId, name: "Fictícia", slug: "ficticia" })
    .returning({ id: serviceCategories.id });
  const [service] = await db
    .insert(services)
    .values({
      clinicId,
      categoryId: category!.id,
      name: "Serviço fictício",
      slug: "servico-ficticio",
      durationMinutes: 30,
      priceDisplay: "hidden",
    })
    .returning({ id: services.id });
  serviceId = service!.id;
  for (const [name, amountCents] of [
    ["Dinheiro", 9000],
    ["Pix", 28000],
  ] as const) {
    const [method] = await db
      .insert(paymentMethods)
      .values({ clinicId, name })
      .returning({ id: paymentMethods.id });
    await db.insert(receipts).values({
      clinicId,
      description: "Entrada fictícia",
      amountCents,
      receivedOn: DAY,
      paymentMethodId: method!.id,
    });
  }
});

afterAll(async () => {
  await wipe();
  await endPools();
});

it("records the closing with the drawer against the cash of the day", async () => {
  expect(await getDayClosing(clinicId, DAY)).toBeNull();
  expect(await closeDay(clinicId, DAY, 8000, userId)).toEqual({
    countedCents: 8000,
    drawerCents: -1000,
  });
  // Closing again replaces the count.
  await closeDay(clinicId, DAY, 9000, userId);
  expect(await getDayClosing(clinicId, DAY)).toEqual({
    countedCents: 9000,
    drawerCents: 0,
  });
  await closeDay(clinicId, DAY, null, userId);
  expect(await getDayClosing(clinicId, DAY)).toEqual({
    countedCents: null,
    drawerCents: null,
  });
  expect(await getDayClosing(clinicId, "2027-01-23")).toBeNull();
});

it("never shows or writes another clinic's closing", async () => {
  await closeDay(clinicId, DAY, 9000, userId);
  expect(await getDayClosing(otherId, DAY)).toBeNull();
  // The database refuses it even when the code forgets the filter.
  expect(
    await inClinic(otherId, (tx) => tx.select().from(dayClosings)),
  ).toEqual([]);
  await expect(
    inClinic(otherId, (tx) =>
      tx.insert(dayClosings).values({ clinicId, closedOn: "2027-01-24" }),
    ),
  ).rejects.toThrow();
});

it("finds who already has the next visit booked", async () => {
  const visit = (startsAt: Date, status: "confirmed" | "cancelled") => ({
    clinicId,
    patientId,
    serviceId,
    serviceName: "Serviço fictício",
    serviceDurationMinutes: 30,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 30 * 60_000),
    occupiedFrom: startsAt,
    occupiedUntil: new Date(startsAt.getTime() + 30 * 60_000),
    status,
    source: "admin" as const,
    ...(status === "cancelled"
      ? { cancelledAt: NOW, cancelledBy: "clinic" as const }
      : {}),
  });
  await db
    .insert(appointments)
    .values([
      visit(new Date("2027-01-22T10:00:00-03:00"), "confirmed"),
      visit(new Date("2027-01-29T10:00:00-03:00"), "cancelled"),
    ]);
  expect(await clientsWithNextVisit(clinicId, [patientId], NOW)).toEqual([]);
  await db
    .insert(appointments)
    .values(visit(new Date("2027-01-30T10:00:00-03:00"), "confirmed"));
  expect(await clientsWithNextVisit(clinicId, [patientId], NOW)).toEqual([
    patientId,
  ]);
  expect(await clientsWithNextVisit(otherId, [patientId], NOW)).toEqual([]);
});
