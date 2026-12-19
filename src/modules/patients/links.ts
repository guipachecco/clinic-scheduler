import "server-only";

import { aliasedTable, and, asc, eq, isNotNull, isNull } from "drizzle-orm";

import { inClinic, type Tx } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import {
  anamneses,
  clinicalNotes,
  appointments,
  asaasCustomers,
  asaasDeposits,
  auditLogs,
  loyaltyRedemptions,
  patients,
  quotes,
  returnContacts,
  reviews,
  sales,
} from "@/db/schema";
import { cancelActiveLinks } from "@/modules/anamnesis/links";

// The owner's answer to a provisional record: a client who signed up online
// with the phone of a patient the clinic already had (register_client_patient,
// migration 0013). "É a mesma" (confirmLink) merges the provisional record into
// the existing one; "Não é" (rejectLink) turns it into an ordinary record.
// Like the rest of the registry, every function takes the clinicId from the
// session and logs no patient data.

export type PendingLink = {
  provisionalId: string;
  provisionalName: string;
  existingId: string;
  existingName: string;
  // The existing record is already tied to another client account: it cannot
  // take this one too (one account per patient row).
  existingHasAccount: boolean;
  // The e-mail of the online account, to help the owner decide. Read from
  // the provisional record (registerClientPatient copies the account's
  // e-mail there): app_panel has no access to the accounts table.
  onlineEmail: string | null;
  createdAt: Date;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const existing = aliasedTable(patients, "existing");

// Pending provisional records of the clinic, oldest first. An anonymized
// provisional record is no longer a signup to decide on, and an anonymized
// existing record has nothing left to match (confirmLink refuses it).
export async function listPendingLinks(
  clinicId: string,
): Promise<PendingLink[]> {
  const rows = await inClinic(clinicId, (tx) =>
    tx
      .select({
        provisionalId: patients.id,
        provisionalName: patients.name,
        onlineEmail: patients.email,
        existingId: existing.id,
        existingName: existing.name,
        existingUserId: existing.userId,
        createdAt: patients.createdAt,
      })
      .from(patients)
      .innerJoin(
        existing,
        and(
          eq(existing.clinicId, patients.clinicId),
          eq(existing.id, patients.pendingLinkPatientId),
        ),
      )
      .where(
        and(
          eq(patients.clinicId, clinicId),
          isNotNull(patients.pendingLinkPatientId),
          isNull(patients.anonymizedAt),
          isNull(existing.anonymizedAt),
        ),
      )
      .orderBy(asc(patients.createdAt), asc(patients.id)),
  );
  return rows.map(({ existingUserId, ...row }) => ({
    ...row,
    existingHasAccount: existingUserId !== null,
  }));
}

// The provisional record and the patient it matched, locked for the rest of
// the transaction (provisional first, then existing: the same order in every
// call). Null when either is missing in this clinic, the provisional record
// is not pending or was anonymized.
async function lockPair(tx: Tx, clinicId: string, provisionalId: string) {
  const [provisional] = await tx
    .select({
      id: patients.id,
      userId: patients.userId,
      phone: patients.phone,
      pendingLinkPatientId: patients.pendingLinkPatientId,
      anonymizedAt: patients.anonymizedAt,
    })
    .from(patients)
    .where(and(eq(patients.clinicId, clinicId), eq(patients.id, provisionalId)))
    .for("update");
  if (
    !provisional ||
    provisional.anonymizedAt ||
    !provisional.pendingLinkPatientId
  ) {
    return null;
  }
  const [match] = await tx
    .select({
      id: patients.id,
      userId: patients.userId,
      phone: patients.phone,
      anonymizedAt: patients.anonymizedAt,
    })
    .from(patients)
    .where(
      and(
        eq(patients.clinicId, clinicId),
        eq(patients.id, provisional.pendingLinkPatientId),
      ),
    )
    .for("update");
  if (!match) return null;
  return { provisional, existing: match };
}

// "É a mesma": in one transaction, the provisional record's appointments,
// quotes, sales, reviews, loyalty rewards, Pix deposits and history move to the existing
// record, which takes the client's account; the provisional record is deleted. Refused when the
// existing record already has an account. An anonymized existing record has
// no personal data left to match, so it counts as not found.
export async function confirmLink(
  clinicId: string,
  provisionalId: string,
  actorUserId: string,
): Promise<
  { ok: true } | { ok: false; reason: "not_found" | "existing_has_account" }
> {
  if (!UUID_PATTERN.test(provisionalId)) {
    return { ok: false, reason: "not_found" };
  }
  return inClinic(clinicId, async (tx) => {
    const pair = await lockPair(tx, clinicId, provisionalId);
    if (!pair || pair.existing.anonymizedAt) {
      return { ok: false, reason: "not_found" } as const;
    }
    if (pair.existing.userId !== null) {
      return { ok: false, reason: "existing_has_account" } as const;
    }
    const existingId = pair.existing.id;

    const moved = await tx
      .update(appointments)
      .set({ patientId: existingId })
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          eq(appointments.patientId, provisionalId),
        ),
      )
      .returning({ id: appointments.id });
    // Normally a provisional record has online bookings only; finance rows
    // the owner may have opened for it follow it too, so nothing is lost.
    await tx
      .update(quotes)
      .set({ patientId: existingId })
      .where(
        and(eq(quotes.clinicId, clinicId), eq(quotes.patientId, provisionalId)),
      );
    await tx
      .update(sales)
      .set({ patientId: existingId })
      .where(
        and(eq(sales.clinicId, clinicId), eq(sales.patientId, provisionalId)),
      );
    // Her reviews and the rewards she received follow her: both reference
    // the patient ON DELETE restrict, and the panel may change only their
    // patient_id (migration 0018).
    await tx
      .update(reviews)
      .set({ patientId: existingId })
      .where(
        and(
          eq(reviews.clinicId, clinicId),
          eq(reviews.patientId, provisionalId),
        ),
      );
    await tx
      .update(loyaltyRedemptions)
      .set({ patientId: existingId })
      .where(
        and(
          eq(loyaltyRedemptions.clinicId, clinicId),
          eq(loyaltyRedemptions.patientId, provisionalId),
        ),
      );
    await tx
      .update(returnContacts)
      .set({ patientId: existingId })
      .where(
        and(
          eq(returnContacts.clinicId, clinicId),
          eq(returnContacts.patientId, provisionalId),
        ),
      );
    await cancelActiveLinks(tx, clinicId, provisionalId);
    await tx
      .update(anamneses)
      .set({ patientId: existingId })
      .where(
        and(
          eq(anamneses.clinicId, clinicId),
          eq(anamneses.patientId, provisionalId),
        ),
      );
    // Her session notes, completed ones too (migration 0051 lets patient_id
    // change); their addenda follow the note.
    await tx
      .update(clinicalNotes)
      .set({ patientId: existingId })
      .where(
        and(
          eq(clinicalNotes.clinicId, clinicId),
          eq(clinicalNotes.patientId, provisionalId),
        ),
      );
    // Her Pix deposits follow her (the panel may change only their patient_id
    // among the identity columns, migration 0038). Her Asaas customer follows
    // her too, unless the existing record already has one: one per patient,
    // and the existing one is kept.
    await tx
      .update(asaasDeposits)
      .set({ patientId: existingId, updatedAt: new Date() })
      .where(
        and(
          eq(asaasDeposits.clinicId, clinicId),
          eq(asaasDeposits.patientId, provisionalId),
        ),
      );
    const [existingCustomer] = await tx
      .select({ id: asaasCustomers.id })
      .from(asaasCustomers)
      .where(
        and(
          eq(asaasCustomers.clinicId, clinicId),
          eq(asaasCustomers.patientId, existingId),
        ),
      );
    const provisionalCustomer = and(
      eq(asaasCustomers.clinicId, clinicId),
      eq(asaasCustomers.patientId, provisionalId),
    );
    if (existingCustomer) {
      await tx.delete(asaasCustomers).where(provisionalCustomer);
    } else {
      await tx
        .update(asaasCustomers)
        .set({ patientId: existingId, updatedAt: new Date() })
        .where(provisionalCustomer);
    }
    // Its history (owner edits) now belongs to the existing record. The panel
    // may change only entity_id of audit_logs (migration 0015).
    await tx
      .update(auditLogs)
      .set({ entityId: existingId })
      .where(
        and(
          eq(auditLogs.clinicId, clinicId),
          eq(auditLogs.entityType, "patient"),
          eq(auditLogs.entityId, provisionalId),
        ),
      );

    // Deleted before the account moves: one account per patient row.
    await tx
      .delete(patients)
      .where(
        and(eq(patients.clinicId, clinicId), eq(patients.id, provisionalId)),
      );
    await tx
      .update(patients)
      // A phone-less record takes the phone of the signup (deleted above, so
      // the unique name and phone rule cannot clash with it).
      .set({
        userId: pair.provisional.userId,
        ...(pair.existing.phone === null && pair.provisional.phone
          ? { phone: pair.provisional.phone }
          : {}),
      })
      .where(and(eq(patients.clinicId, clinicId), eq(patients.id, existingId)));

    await tx.insert(auditLogs).values({
      clinicId,
      actorType: "admin",
      actorUserId,
      action: "patient.link_confirmed",
      entityType: "patient",
      entityId: existingId,
      changes: { mergedPatientId: provisionalId, appointments: moved.length },
    });
    return { ok: true } as const;
  });
}

// "Não é": the provisional record becomes an ordinary one. Refused when it
// has the same name and phone as another record of the clinic (the unique
// rule it was exempt from while pending): the owner changes its name first.
export async function rejectLink(
  clinicId: string,
  provisionalId: string,
  actorUserId: string,
): Promise<
  { ok: true } | { ok: false; reason: "not_found" | "same_name_and_phone" }
> {
  if (!UUID_PATTERN.test(provisionalId)) {
    return { ok: false, reason: "not_found" };
  }
  try {
    return await inClinic(clinicId, async (tx) => {
      const pair = await lockPair(tx, clinicId, provisionalId);
      if (!pair) return { ok: false, reason: "not_found" } as const;

      await tx
        .update(patients)
        .set({ pendingLinkPatientId: null })
        .where(
          and(eq(patients.clinicId, clinicId), eq(patients.id, provisionalId)),
        );
      await tx.insert(auditLogs).values({
        clinicId,
        actorType: "admin",
        actorUserId,
        action: "patient.link_rejected",
        entityType: "patient",
        entityId: provisionalId,
        changes: { existingPatientId: pair.existing.id },
      });
      return { ok: true } as const;
    });
  } catch (error) {
    // The transaction rolled back: nothing changed.
    if (isUniqueViolation(error, "patients_phone_name_idx")) {
      return { ok: false, reason: "same_name_and_phone" };
    }
    throw error;
  }
}
