import "server-only";

import { and, asc, count, desc, eq, sql } from "drizzle-orm";

import { inClinic, type Tx } from "@/db/client";
import {
  appointments,
  clinics,
  loyaltyRedemptions,
  patients,
  reviews,
} from "@/db/schema";

import { geocodeAddress } from "@/modules/geo/geocode";

import type { Amenity, ClinicPageInput, LoyaltyInput } from "./fields";

// The owner's side of the clinic page, as app_panel inside the clinic
// (inClinic). Inputs are already parsed by the schemas in ./fields. Actor ids
// come from the server session, never from the browser.

export type ClinicPageSettings = ClinicPageInput & {
  loyaltyEnabled: boolean;
  loyaltyVisits: number;
  loyaltyReward: string | null;
};

export async function getClinicPageSettings(
  clinicId: string,
): Promise<ClinicPageSettings | null> {
  return inClinic(clinicId, async (tx) => {
    const [row] = await tx
      .select({
        whatsappPhone: clinics.whatsappPhone,
        contactEmail: clinics.contactEmail,
        address: clinics.address,
        mapsUrl: clinics.mapsUrl,
        instagramHandle: clinics.instagramHandle,
        amenities: clinics.amenities,
        onlineBookingEnabled: clinics.onlineBookingChoice,
        loyaltyEnabled: clinics.loyaltyChoice,
        loyaltyVisits: clinics.loyaltyVisits,
        loyaltyReward: clinics.loyaltyReward,
      })
      .from(clinics)
      .where(eq(clinics.id, clinicId));
    return row ? { ...row, amenities: row.amenities as Amenity[] } : null;
  });
}

type Location = { latitude: number | null; longitude: number | null };

// Where the address is, looked up only when it changed (or was never found);
// undefined keeps the stored location. Called outside any transaction: the
// lookup can take seconds.
async function locationFor(
  clinicId: string,
  address: string | null,
): Promise<Location | undefined> {
  const [current] = await inClinic(clinicId, (tx) =>
    tx
      .select({ address: clinics.address, latitude: clinics.latitude })
      .from(clinics)
      .where(eq(clinics.id, clinicId)),
  );
  if (current?.address === address && current.latitude !== null) return;
  if (!address) return { latitude: null, longitude: null };
  return (await geocodeAddress(address)) ?? { latitude: null, longitude: null };
}

// Looks the clinic's saved address up again (pnpm geocode). True when found.
export async function refreshClinicLocation(clinicId: string) {
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .select({ address: clinics.address })
      .from(clinics)
      .where(eq(clinics.id, clinicId)),
  );
  const point = row?.address ? await geocodeAddress(row.address) : null;
  const location = point ?? { latitude: null, longitude: null };
  await inClinic(clinicId, (tx) =>
    tx.update(clinics).set(location).where(eq(clinics.id, clinicId)),
  );
  return point !== null;
}

export async function updateClinicPage(
  clinicId: string,
  input: ClinicPageInput,
): Promise<void> {
  const location = await locationFor(clinicId, input.address);
  await inClinic(clinicId, (tx) =>
    tx
      .update(clinics)
      .set({
        ...location,
        whatsappPhone: input.whatsappPhone,
        contactEmail: input.contactEmail,
        address: input.address,
        mapsUrl: input.mapsUrl,
        instagramHandle: input.instagramHandle,
        amenities: input.amenities,
        onlineBookingChoice: input.onlineBookingEnabled,
        updatedAt: new Date(),
      })
      .where(eq(clinics.id, clinicId)),
  );
}

// The owner's switch for the WhatsApp reminder of the whole clinic.
export async function setWhatsappReminders(
  clinicId: string,
  enabled: boolean,
): Promise<void> {
  await inClinic(clinicId, (tx) =>
    tx
      .update(clinics)
      .set({ whatsappRemindersEnabled: enabled })
      .where(eq(clinics.id, clinicId)),
  );
}

export async function updateLoyalty(
  clinicId: string,
  input: LoyaltyInput,
): Promise<void> {
  await inClinic(clinicId, (tx) =>
    tx
      .update(clinics)
      .set({
        loyaltyChoice: input.enabled,
        loyaltyVisits: input.visits,
        loyaltyReward: input.reward === "" ? null : input.reward,
        updatedAt: new Date(),
      })
      .where(eq(clinics.id, clinicId)),
  );
}

export type PanelReview = {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
  isHidden: boolean;
  patientId: string;
  patientName: string;
};

// Every review, hidden ones included, newest first, with the full name.
export async function listReviews(clinicId: string): Promise<PanelReview[]> {
  return inClinic(clinicId, async (tx) => {
    const rows = await tx
      .select({
        id: reviews.id,
        rating: reviews.rating,
        comment: reviews.comment,
        createdAt: reviews.createdAt,
        isHidden: reviews.isHidden,
        patientId: reviews.patientId,
        patientName: patients.name,
      })
      .from(reviews)
      .innerJoin(
        patients,
        and(
          eq(patients.clinicId, reviews.clinicId),
          eq(patients.id, reviews.patientId),
        ),
      )
      .where(eq(reviews.clinicId, clinicId))
      .orderBy(desc(reviews.createdAt), asc(reviews.id));
    return rows;
  });
}

// The clinic's time zone, to show the review dates on its own calendar.
export async function getClinicTimezone(clinicId: string): Promise<string> {
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .select({ timezone: clinics.timezone })
      .from(clinics)
      .where(eq(clinics.id, clinicId)),
  );
  return row?.timezone ?? "America/Sao_Paulo";
}

// Hides or shows a review; false when it is not in this clinic. actorUserId
// is the signed-in owner's id from the session.
export async function setReviewHidden(
  clinicId: string,
  reviewId: string,
  hidden: boolean,
  actorUserId: string,
): Promise<boolean> {
  return inClinic(clinicId, async (tx) => {
    const rows = await tx
      .update(reviews)
      .set(
        hidden
          ? { isHidden: true, hiddenAt: new Date(), hiddenBy: actorUserId }
          : { isHidden: false, hiddenAt: null, hiddenBy: null },
      )
      .where(and(eq(reviews.clinicId, clinicId), eq(reviews.id, reviewId)))
      .returning({ id: reviews.id });
    return rows.length > 0;
  });
}

export type PatientLoyalty = {
  enabled: boolean;
  visits: number;
  reward: string | null;
  stamps: number;
  prize: boolean;
};

async function readLoyalty(
  tx: Tx,
  clinicId: string,
  patientId: string,
): Promise<PatientLoyalty> {
  const [clinic] = await tx
    .select({
      enabled: clinics.loyaltyEnabled,
      visits: clinics.loyaltyVisits,
      reward: clinics.loyaltyReward,
    })
    .from(clinics)
    .where(eq(clinics.id, clinicId));
  if (!clinic)
    return {
      enabled: false,
      visits: 10,
      reward: null,
      stamps: 0,
      prize: false,
    };
  const [done] = await tx
    .select({ total: count() })
    .from(appointments)
    .where(
      and(
        eq(appointments.clinicId, clinicId),
        eq(appointments.patientId, patientId),
        eq(appointments.status, "completed"),
      ),
    );
  const [given] = await tx
    .select({ total: count() })
    .from(loyaltyRedemptions)
    .where(
      and(
        eq(loyaltyRedemptions.clinicId, clinicId),
        eq(loyaltyRedemptions.patientId, patientId),
      ),
    );
  const progress = Math.max(
    0,
    Number(done?.total ?? 0) - clinic.visits * Number(given?.total ?? 0),
  );
  return {
    ...clinic,
    stamps: Math.min(progress, clinic.visits),
    prize: progress >= clinic.visits,
  };
}

export async function getPatientLoyalty(
  clinicId: string,
  patientId: string,
): Promise<PatientLoyalty> {
  return inClinic(clinicId, (tx) => readLoyalty(tx, clinicId, patientId));
}

// Records that the patient received the reward. Refused without a prize
// (card off, or fewer completed visits than the card asks for).
export async function redeemLoyalty(
  clinicId: string,
  patientId: string,
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; reason: "no_prize" }> {
  return inClinic(clinicId, async (tx) => {
    // Serializes redemptions of one patient so a double click gives one reward.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('loyalty'), hashtext(${patientId}))`,
    );
    const loyalty = await readLoyalty(tx, clinicId, patientId);
    if (!loyalty.enabled || !loyalty.prize) {
      return { ok: false as const, reason: "no_prize" as const };
    }
    await tx
      .insert(loyaltyRedemptions)
      .values({ clinicId, patientId, createdBy: actorUserId });
    return { ok: true as const };
  });
}
