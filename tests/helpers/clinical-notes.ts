import { db } from "@/db/owner";
import {
  appointments,
  patients,
  serviceCategories,
  services,
} from "@/db/schema";

// Fictitious patients and appointments for the session-note tests.

// Each test file starts at its own random hour, so files running together
// never overlap.
// Within 2025, so they stay in the past.
let slot = Math.floor(Math.random() * 8_000);

export function pgCode(promise: Promise<unknown>) {
  return promise.then(
    () => undefined,
    (error: { code?: string; cause?: { code?: string } }) =>
      error.cause?.code ?? error.code,
  );
}

export async function newPatient(
  clinicId: string,
  name: string,
  phone: string,
  birthDate: string | null = "1990-05-10",
) {
  const [row] = await db
    .insert(patients)
    .values({
      clinicId,
      name,
      nameNormalized: name.toLowerCase(),
      phone,
      birthDate,
    })
    .returning({ id: patients.id });
  return row!.id;
}

// A completed appointment (or of the given status) at its own hour of 2025,
// so none overlap. The service and category are new each time.
export async function newAppointment(
  clinicId: string,
  patientId: string,
  status: (typeof appointments.$inferInsert)["status"] = "completed",
  professionalId?: string,
) {
  const n = slot++;
  const tag = `${Date.now().toString(36)}-${n}`;
  const [category] = await db
    .insert(serviceCategories)
    .values({
      clinicId,
      name: `Categoria Evolução ${tag}`,
      slug: `cat-ev-${tag}`,
    })
    .returning({ id: serviceCategories.id });
  const [service] = await db
    .insert(services)
    .values({
      clinicId,
      categoryId: category!.id,
      name: "Limpeza Fictícia",
      slug: `limpeza-ev-${tag}`,
      durationMinutes: 30,
      priceCents: 10000,
      priceDisplay: "fixed",
      isActive: true,
    })
    .returning({ id: services.id });
  const startsAt = new Date(Date.UTC(2025, 0, 1, 0) + n * 3_600_000);
  const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
  const [row] = await db
    .insert(appointments)
    .values({
      clinicId,
      patientId,
      serviceId: service!.id,
      serviceName: "Limpeza Fictícia",
      serviceDurationMinutes: 30,
      startsAt,
      endsAt,
      occupiedFrom: startsAt,
      occupiedUntil: endsAt,
      status,
      source: "admin",
      ...(professionalId ? { professionalId } : {}),
    })
    .returning({ id: appointments.id });
  return row!.id;
}
