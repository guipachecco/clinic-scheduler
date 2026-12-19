import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  appointments,
  businessHours,
  patients,
  serviceCategories,
  services,
} from "@/db/schema";
import type { CalendarEvent } from "@/modules/agenda-import/ics";
import {
  buildReview,
  checkRows,
  type ReviewRow,
} from "@/modules/agenda-import/review";

import { defaultProfessional, otherClinic } from "../helpers/clinic";

// The review list of a calendar import: client matching, one service per
// event, conflicts, already imported, all-day and outside-hours rows. In
// clinics of their own; every record is fictitious.

const NOW = new Date("2034-12-01T12:00:00Z");
const HOUR = 60 * 60 * 1000;

let clinicId: string;
let secondClinicId: string;
let professionalId: string;
let escovaId: string;
let peMaoId: string;
let foreignServiceId: string;

// 2035-01-02 is a Tuesday; 13:00 UTC = 10:00 in São Paulo.
const at = (hhmm: string) => new Date(`2035-01-02T${hhmm}:00Z`);

let seq = 0;
function event(
  summary: string,
  startsAt: Date,
  endsAt: Date | null = new Date(startsAt.getTime() + HOUR),
  extra: Partial<CalendarEvent> = {},
): CalendarEvent {
  seq += 1;
  return {
    uid: `uid-${seq}`,
    startsAt,
    endsAt,
    allDay: false,
    summary,
    description: "",
    ...extra,
  };
}

async function createPatient(
  name: string,
  phone: string | null = null,
  clinic = clinicId,
) {
  const [row] = await db
    .insert(patients)
    .values({
      clinicId: clinic,
      name,
      nameNormalized: name.toLowerCase(),
      phone,
    })
    .returning({ id: patients.id });
  return row!.id;
}

async function createAppointment(
  patientId: string,
  startsAt: Date,
  endsAt: Date,
  importUid: string | null = null,
) {
  await db.insert(appointments).values({
    clinicId,
    patientId,
    serviceId: escovaId,
    professionalId,
    serviceName: "Escova",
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

const review = (events: CalendarEvent[]) =>
  buildReview(clinicId, events, { professionalId, now: NOW });

async function seedServices(clinic: string, prefix: string) {
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId: clinic, name: `${prefix} cat`, slug: `${prefix}-cat` })
    .returning({ id: serviceCategories.id });
  return db
    .insert(services)
    .values([
      {
        clinicId: clinic,
        categoryId: category!.id,
        name: "Escova",
        slug: `${prefix}-escova`,
        durationMinutes: 60,
        isActive: true,
      },
      {
        clinicId: clinic,
        categoryId: category!.id,
        name: "Pé e mão",
        slug: `${prefix}-pe-mao`,
        durationMinutes: 90,
        isActive: true,
      },
    ])
    .returning({ id: services.id });
}

async function clearClinic(id: string) {
  await db.delete(appointments).where(eq(appointments.clinicId, id));
  await db.delete(patients).where(eq(patients.clinicId, id));
}

async function clearAll(id: string) {
  await clearClinic(id);
  await db.delete(businessHours).where(eq(businessHours.clinicId, id));
  await db.delete(services).where(eq(services.clinicId, id));
  await db.delete(serviceCategories).where(eq(serviceCategories.clinicId, id));
}

beforeAll(async () => {
  clinicId = await otherClinic("clinica-conferir-agenda");
  secondClinicId = await otherClinic("clinica-conferir-agenda-2");
  await clearAll(clinicId);
  await clearAll(secondClinicId);
  [{ id: escovaId }, { id: peMaoId }] = (await seedServices(
    clinicId,
    "conf",
  )) as [{ id: string }, { id: string }];
  [{ id: foreignServiceId }] = (await seedServices(
    secondClinicId,
    "conf2",
  )) as [{ id: string }];
  // Monday to Saturday, 09:00-18:00.
  await db.insert(businessHours).values(
    [1, 2, 3, 4, 5, 6].map((weekday) => ({
      clinicId,
      weekday,
      startTime: "09:00",
      endTime: "18:00",
    })),
  );
  professionalId = (await defaultProfessional(clinicId)).id;
});

beforeEach(async () => {
  await clearClinic(clinicId);
  await clearClinic(secondClinicId);
});

afterAll(async () => {
  await clearAll(clinicId);
  await clearAll(secondClinicId);
  await endPools();
});

describe("buildReview", () => {
  it("returns the active services and a ready row", async () => {
    const { rows, services: list } = await review([
      event("Joana escova", at("13:00")),
    ]);
    expect(list.map((s) => s.name).sort()).toEqual(["Escova", "Pé e mão"]);
    expect(rows[0]).toMatchObject({
      original: "Joana escova",
      name: "Joana",
      serviceId: escovaId,
      patientId: null,
      patientChoices: [],
      checked: true,
      problem: "none",
      conflictWith: null,
      outsideHours: false,
      startsAt: at("13:00").toISOString(),
      endsAt: at("14:00").toISOString(),
    });
  });

  it("links a row to the only patient with that normalized name", async () => {
    const id = await createPatient("Joana Silva");
    const { rows } = await review([event("Joána  SILVA escova", at("13:00"))]);
    expect(rows[0]).toMatchObject({
      patientId: id,
      patientChoices: [],
      problem: "none",
      checked: true,
    });
  });

  it("offers a choice when two patients share the name", async () => {
    await createPatient("Joana Silva", "+5511900005501");
    await createPatient("Joana Silva", "+5511900005502");
    const { rows } = await review([event("Joana Silva escova", at("13:00"))]);
    expect(rows[0]!.problem).toBe("choose_patient");
    expect(rows[0]!.checked).toBe(false);
    expect(rows[0]!.patientId).toBeNull();
    expect(rows[0]!.patientChoices).toHaveLength(2);
  });

  it("uses phone + name when the title has a phone", async () => {
    await createPatient("Joana Silva", "+5511900005501");
    const second = await createPatient("Joana Silva", "+5511900005502");
    const { rows } = await review([
      event("Joana Silva escova 11 90000-5502", at("13:00")),
    ]);
    expect(rows[0]).toMatchObject({
      phone: "+5511900005502",
      patientId: second,
      patientChoices: [],
      problem: "none",
    });
  });

  it("falls back to the one same-name patient without phone", async () => {
    await createPatient("Joana Silva", "+5511900005501");
    const noPhone = await createPatient("Joana Silva");
    const { rows } = await review([
      event("Joana Silva escova 11 90000-5502", at("13:00")),
    ]);
    expect(rows[0]).toMatchObject({
      phone: "+5511900005502",
      patientId: noPhone,
      patientChoices: [],
      problem: "none",
    });
  });

  it("offers a choice between same-name patients without phone", async () => {
    await createPatient("Joana Silva", "+5511900005501");
    await createPatient("Joana Silva");
    await createPatient("Joana Silva");
    const { rows } = await review([
      event("Joana Silva escova 11 90000-5502", at("13:00")),
    ]);
    expect(rows[0]!.problem).toBe("choose_patient");
    expect(rows[0]!.patientId).toBeNull();
    expect(rows[0]!.patientChoices).toHaveLength(2);
  });

  it("treats the same name twice in one import as one new patient", async () => {
    const { rows } = await review([
      event("Bia escova", at("13:00")),
      event("bia escova", at("15:00")),
    ]);
    for (const row of rows) {
      expect(row).toMatchObject({
        patientId: null,
        patientChoices: [],
        problem: "none",
        checked: true,
      });
    }
  });

  it("flags two overlapping rows and unchecks the later one", async () => {
    const { rows } = await review([
      event("Bia escova", at("13:30")),
      event("Ana escova", at("13:00")),
    ]);
    expect(rows[1]).toMatchObject({ problem: "none", checked: true });
    expect(rows[0]).toMatchObject({
      problem: "conflict",
      checked: false,
      conflictWith: "Ana",
    });
  });

  it("flags a row that overlaps an existing appointment of the professional", async () => {
    const id = await createPatient("Carla Antiga");
    await createAppointment(id, at("13:00"), at("14:00"));
    const { rows } = await review([
      event("Bia escova", at("13:30")),
      event("Ana escova", at("14:00")),
    ]);
    expect(rows[0]).toMatchObject({
      problem: "conflict",
      checked: false,
      conflictWith: "Carla Antiga",
    });
    expect(rows[1]).toMatchObject({ problem: "none", checked: true });
  });

  it("marks rows whose uid was already imported, unchecked", async () => {
    const id = await createPatient("Bia");
    const first = event("Bia escova", at("13:00"));
    await createAppointment(id, at("13:00"), at("14:00"), first.uid);
    const { rows } = await review([first]);
    expect(rows[0]).toMatchObject({
      problem: "already_imported",
      checked: false,
    });
  });

  it("leaves all-day events unchecked", async () => {
    const { rows } = await review([
      event("Bia escova", at("03:00"), null, { allDay: true }),
    ]);
    expect(rows[0]).toMatchObject({ problem: "all_day", checked: false });
  });

  it("fills a missing end with the service duration", async () => {
    const { rows } = await review([event("Bia pé e mão", at("13:00"), null)]);
    expect(rows[0]).toMatchObject({
      serviceId: peMaoId,
      endsAt: new Date(at("13:00").getTime() + 1.5 * HOUR).toISOString(),
      problem: "none",
    });
  });

  it("flags rows outside business hours but keeps them checked", async () => {
    const { rows } = await review([event("Bia escova", at("22:00"))]);
    expect(rows[0]).toMatchObject({
      outsideHours: true,
      problem: "none",
      checked: true,
    });
  });

  it("flags rows without service or name", async () => {
    const { rows } = await review([
      event("Bia", at("13:00")),
      event("escova", at("15:00")),
    ]);
    expect(rows[0]).toMatchObject({
      problem: "missing_service",
      checked: false,
    });
    expect(rows[1]).toMatchObject({ problem: "missing_name", checked: false });
  });
});

describe("checkRows", () => {
  it("rechecks a row after the owner fixes it", async () => {
    const { rows } = await review([event("Bia", at("13:00"), null)]);
    const fixed: ReviewRow = {
      ...rows[0]!,
      serviceId: escovaId,
      checked: true,
    };
    const [row] = await checkRows(clinicId, [fixed], { professionalId });
    expect(row).toMatchObject({
      problem: "none",
      checked: true,
      endsAt: at("14:00").toISOString(),
    });
  });

  it("keeps a chosen patient among the choices", async () => {
    await createPatient("Joana Silva");
    const second = await createPatient("Joana Silva");
    const { rows } = await review([event("Joana Silva escova", at("13:00"))]);
    const [row] = await checkRows(
      clinicId,
      [{ ...rows[0]!, patientId: second, checked: true }],
      { professionalId },
    );
    expect(row).toMatchObject({
      patientId: second,
      problem: "none",
      checked: true,
    });
  });

  it("lets the owner uncheck a ready row", async () => {
    const { rows } = await review([event("Bia escova", at("13:00"))]);
    const [row] = await checkRows(clinicId, [{ ...rows[0]!, checked: false }], {
      professionalId,
    });
    expect(row).toMatchObject({ problem: "none", checked: false });
  });

  it("ignores patientId and serviceId from another clinic", async () => {
    const foreign = await createPatient("Bia", null, secondClinicId);
    const { rows } = await review([event("Bia escova", at("13:00"))]);
    const [row] = await checkRows(
      clinicId,
      [
        {
          ...rows[0]!,
          patientId: foreign,
          serviceId: foreignServiceId,
          checked: true,
        },
      ],
      { professionalId },
    );
    expect(row).toMatchObject({
      patientId: null,
      serviceId: null,
      problem: "missing_service",
      checked: false,
    });
  });

  it("ignores an anonymized patient", async () => {
    const id = await createPatient("Bia");
    await db
      .update(patients)
      .set({ nameNormalized: null, anonymizedAt: new Date() })
      .where(eq(patients.id, id));
    const { rows } = await review([event("Bia escova", at("13:00"))]);
    const [row] = await checkRows(clinicId, [{ ...rows[0]!, patientId: id }], {
      professionalId,
    });
    expect(row!.patientId).toBeNull();
  });
});
