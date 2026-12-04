import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { and, desc, eq, inArray, isNull } from "drizzle-orm";

import { inClinic, type Tx } from "@/db/client";
import { anamneses, clinicalLinks, patients } from "@/db/schema";

import { audit, templatesInScope, type Actor } from "./anamnesis";
import { isClinicalTemplate } from "./template";

// The clinic's side of the link a patient answers an anamnesis by. The code
// leaves this module once, to be sent to her; the database keeps its hash.

const LINK_DAYS = 7;
const MAX_ATTEMPTS = 5;

export type LinkRefusal =
  "not_found" | "no_birth_date" | "no_phone" | "pending_link";

export type LinkResult =
  | { ok: true; anamnesisId: string; code: string }
  | { ok: false; reason: LinkRefusal };

export type LinkState = "active" | "expired" | "locked" | "cancelled" | "none";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOT_FOUND = { ok: false, reason: "not_found" } as const;

export const newSecret = () => randomBytes(32).toString("base64url");

export const hashSecret = (secret: string) =>
  createHash("sha256").update(secret).digest("hex");

async function refusal(
  tx: Tx,
  clinicId: string,
  patientId: string,
): Promise<LinkRefusal | null> {
  const [patient] = await tx
    .select({
      birthDate: patients.birthDate,
      phone: patients.phone,
      pending: patients.pendingLinkPatientId,
    })
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)));
  if (!patient) return "not_found";
  if (patient.pending) return "pending_link";
  if (!patient.birthDate) return "no_birth_date";
  if (!patient.phone) return "no_phone";
  return null;
}

async function insertLink(
  tx: Tx,
  clinicId: string,
  anamnesisId: string,
  actor: Actor,
  now: Date,
): Promise<string> {
  const code = newSecret();
  await tx.insert(clinicalLinks).values({
    clinicId,
    anamnesisId,
    codeHash: hashSecret(code),
    expiresAt: new Date(now.getTime() + LINK_DAYS * 86_400_000),
    createdByUserId: actor.userId,
  });
  return code;
}

const activeLink = (clinicId: string) =>
  and(
    eq(clinicalLinks.clinicId, clinicId),
    isNull(clinicalLinks.usedAt),
    isNull(clinicalLinks.cancelledAt),
  );

// A blank anamnesis, for her to answer, and its link.
export async function createAnamnesisLink(
  clinicId: string,
  patientId: string,
  templateId: string,
  actor: Actor,
  today: string,
  now: Date = new Date(),
): Promise<LinkResult> {
  if (actor.isRoot || !isClinicalTemplate(templateId)) return NOT_FOUND;
  return inClinic(clinicId, async (tx): Promise<LinkResult> => {
    const templates = await templatesInScope(tx, clinicId, patientId, true);
    if (!templates?.has(templateId)) return NOT_FOUND;
    const reason = await refusal(tx, clinicId, patientId);
    if (reason) return { ok: false, reason };
    const [row] = await tx
      .insert(anamneses)
      .values({
        clinicId,
        patientId,
        template: templateId,
        takenOn: today,
        status: "awaiting_patient",
        createdByUserId: actor.userId,
        updatedByUserId: actor.userId,
        // Millisecond precision, like every panel write (version check).
        updatedAt: new Date(),
      })
      .returning({ id: anamneses.id });
    const id = row!.id;
    const code = await insertLink(tx, clinicId, id, actor, now);
    await audit(tx, clinicId, actor, "anamnesis.link_created", id, patientId);
    return { ok: true, anamnesisId: id, code };
  });
}

// Locks the anamnesis; false when it is not waiting for her.
async function lockAwaiting(
  tx: Tx,
  clinicId: string,
  patientId: string,
  anamnesisId: string,
): Promise<boolean> {
  const templates = await templatesInScope(tx, clinicId, patientId, true);
  if (!templates) return false;
  const [row] = await tx
    .select({ template: anamneses.template, status: anamneses.status })
    .from(anamneses)
    .where(
      and(
        eq(anamneses.id, anamnesisId),
        eq(anamneses.clinicId, clinicId),
        eq(anamneses.patientId, patientId),
      ),
    )
    .for("update");
  return (
    !!row && templates.has(row.template) && row.status === "awaiting_patient"
  );
}

const cancelOf = (tx: Tx, clinicId: string, anamnesisId: string) =>
  tx
    .update(clinicalLinks)
    .set({ cancelledAt: new Date() })
    .where(
      and(activeLink(clinicId), eq(clinicalLinks.anamnesisId, anamnesisId)),
    );

// Another link for the same anamnesis; the previous one stops working and
// what she already wrote stays.
export async function renewAnamnesisLink(
  clinicId: string,
  patientId: string,
  anamnesisId: string,
  actor: Actor,
  now: Date = new Date(),
): Promise<LinkResult> {
  if (actor.isRoot || !UUID_PATTERN.test(anamnesisId)) return NOT_FOUND;
  return inClinic(clinicId, async (tx): Promise<LinkResult> => {
    if (!(await lockAwaiting(tx, clinicId, patientId, anamnesisId))) {
      return NOT_FOUND;
    }
    const reason = await refusal(tx, clinicId, patientId);
    if (reason) return { ok: false, reason };
    await cancelOf(tx, clinicId, anamnesisId);
    const code = await insertLink(tx, clinicId, anamnesisId, actor, now);
    await audit(
      tx,
      clinicId,
      actor,
      "anamnesis.link_renewed",
      anamnesisId,
      patientId,
    );
    return { ok: true, anamnesisId, code };
  });
}

// The clinic takes the anamnesis back, with what she already wrote.
export async function cancelAnamnesisLink(
  clinicId: string,
  patientId: string,
  anamnesisId: string,
  actor: Actor,
): Promise<{ ok: boolean }> {
  if (actor.isRoot || !UUID_PATTERN.test(anamnesisId)) return { ok: false };
  return inClinic(clinicId, async (tx) => {
    if (!(await lockAwaiting(tx, clinicId, patientId, anamnesisId))) {
      return { ok: false };
    }
    await cancelOf(tx, clinicId, anamnesisId);
    await tx
      .update(anamneses)
      .set({
        status: "in_progress",
        updatedByUserId: actor.userId,
        updatedAt: new Date(),
      })
      .where(
        and(eq(anamneses.id, anamnesisId), eq(anamneses.clinicId, clinicId)),
      );
    await audit(
      tx,
      clinicId,
      actor,
      "anamnesis.link_cancelled",
      anamnesisId,
      patientId,
    );
    return { ok: true };
  });
}

// Every active link of a patient, whose row the caller holds locked.
export async function cancelActiveLinks(
  tx: Tx,
  clinicId: string,
  patientId: string,
): Promise<void> {
  const hers = tx
    .select({ id: anamneses.id })
    .from(anamneses)
    .where(
      and(eq(anamneses.clinicId, clinicId), eq(anamneses.patientId, patientId)),
    );
  await tx
    .update(clinicalLinks)
    .set({ cancelledAt: new Date() })
    .where(and(activeLink(clinicId), inArray(clinicalLinks.anamnesisId, hers)));
}

// The anamnesis' newest link.
export async function getLink(
  clinicId: string,
  anamnesisId: string,
  now: Date = new Date(),
): Promise<{ state: LinkState; expiresAt: Date | null }> {
  const none = { state: "none", expiresAt: null } as const;
  if (!UUID_PATTERN.test(anamnesisId)) return none;
  return inClinic(clinicId, async (tx) => {
    const [link] = await tx
      .select()
      .from(clinicalLinks)
      .where(
        and(
          eq(clinicalLinks.clinicId, clinicId),
          eq(clinicalLinks.anamnesisId, anamnesisId),
        ),
      )
      .orderBy(desc(clinicalLinks.createdAt), desc(clinicalLinks.id))
      .limit(1);
    if (!link || link.usedAt) return none;
    const state: LinkState = link.cancelledAt
      ? "cancelled"
      : link.attempts >= MAX_ATTEMPTS
        ? "locked"
        : link.expiresAt <= now
          ? "expired"
          : "active";
    return { state, expiresAt: link.expiresAt };
  });
}

export async function getLinkState(
  clinicId: string,
  anamnesisId: string,
): Promise<LinkState> {
  return (await getLink(clinicId, anamnesisId)).state;
}
