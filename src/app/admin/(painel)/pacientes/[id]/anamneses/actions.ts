"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import * as z from "zod";

import { SITE_URL } from "@/app/site-url";
import {
  createAnamnesis,
  deleteAnamnesis,
  saveAnamnesis,
  setAnamnesisStatus,
  type Actor,
} from "@/modules/anamnesis/anamnesis";
import type { Answers } from "@/modules/anamnesis/fields";
import {
  cancelAnamnesisLink,
  createAnamnesisLink,
  renewAnamnesisLink,
  type LinkRefusal,
  type LinkResult,
} from "@/modules/anamnesis/links";
import {
  getPanelContext,
  isWritable,
  READ_ONLY_ERROR,
  requireAdmin,
  type PanelContext,
} from "@/modules/auth/session";
import { todayInClinic } from "@/modules/patients/fields";
import { getPatient } from "@/modules/patients/patients";
import { anamnesisLinkText, whatsappLink } from "@/modules/reminders/message";

// Server Actions for the anamnesis of a patient. The answers are health data:
// nothing here logs them, and unexpected errors (whose messages may carry
// them) never reach the client.

export type CreateResult =
  { ok: true; id: string } | { ok: false; message: string };

export type SaveResult =
  | { ok: true; updatedAt: string }
  | {
      ok: false;
      reason: "session" | "conflict" | "invalid" | "error";
      fieldErrors?: Record<string, string>;
    };

export type StatusResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: "session" | "conflict" | "error" };

export type DeleteResult = { ok: false; reason: "session" | "error" };

export type LinkActionResult =
  { ok: true; whatsapp: string } | { ok: false; message: string };

const idSchema = z.uuid();
const templateSchema = z.string().max(40);

const actorOf = (session: PanelContext): Actor => ({
  userId: session.user.id,
  isRoot: session.isRoot,
});

const saveSchema = z.object({
  // Checked against the template by saveAnamnesis.
  answers: z.record(z.string(), z.unknown()),
  takenOn: z.string().max(10),
  expectedUpdatedAt: z.string().max(40),
});

const statusSchema = z.enum(["in_progress", "completed"]);

const validIds = (...ids: unknown[]) =>
  ids.every((id) => idSchema.safeParse(id).success);

export async function createAnamnesisAction(
  patientId: string,
  templateId: string,
): Promise<CreateResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, message: READ_ONLY_ERROR };
  const failure = {
    ok: false,
    message: "Não foi possível criar a anamnese. Tente novamente.",
  } as const;
  if (!validIds(patientId) || !templateSchema.safeParse(templateId).success) {
    return failure;
  }
  try {
    const result = await createAnamnesis(
      session.clinicId,
      patientId,
      templateId,
      actorOf(session),
      todayInClinic(),
    );
    return result.ok ? result : failure;
  } catch {
    return failure;
  }
}

// Save, status and delete never redirect: the form keeps what was typed when
// the session is gone or no longer valid for the panel (wrong role, 2FA not
// set up, no open clinic), and the person signs in again in another tab.
export async function saveAnamnesisAction(
  patientId: string,
  id: string,
  input: { answers: Answers; takenOn: string; expectedUpdatedAt: string },
): Promise<SaveResult> {
  const session = await getPanelContext();
  if (!session) return { ok: false, reason: "session" };
  if (!(await isWritable(session))) return { ok: false, reason: "error" };
  const parsed = saveSchema.safeParse(input);
  if (!validIds(patientId, id) || !parsed.success) {
    return { ok: false, reason: "invalid" };
  }
  try {
    const result = await saveAnamnesis(
      session.clinicId,
      patientId,
      id,
      parsed.data,
      actorOf(session),
      todayInClinic(),
    );
    if (result.ok) return result;
    if (result.reason === "not_found") return { ok: false, reason: "error" };
    return {
      ok: false,
      reason: result.reason,
      fieldErrors: result.fieldErrors,
    };
  } catch {
    return { ok: false, reason: "error" };
  }
}

export async function setStatusAction(
  patientId: string,
  id: string,
  status: "in_progress" | "completed",
  expectedUpdatedAt: string,
): Promise<StatusResult> {
  const session = await getPanelContext();
  if (!session) return { ok: false, reason: "session" };
  if (!(await isWritable(session))) return { ok: false, reason: "error" };
  const parsed = statusSchema.safeParse(status);
  const version = z.string().max(40).safeParse(expectedUpdatedAt);
  if (!validIds(patientId, id) || !parsed.success || !version.success) {
    return { ok: false, reason: "error" };
  }
  try {
    const result = await setAnamnesisStatus(
      session.clinicId,
      patientId,
      id,
      parsed.data,
      version.data,
      actorOf(session),
    );
    if (result.ok) return result;
    return { ok: false, reason: result.reason ?? "error" };
  } catch {
    return { ok: false, reason: "error" };
  }
}

// Goes back to the patient's record on success.
export async function deleteAnamnesisAction(
  patientId: string,
  id: string,
): Promise<DeleteResult> {
  const session = await getPanelContext();
  if (!session) return { ok: false, reason: "session" };
  if (!(await isWritable(session))) return { ok: false, reason: "error" };
  if (!validIds(patientId, id)) return { ok: false, reason: "error" };
  let deleted = false;
  try {
    const result = await deleteAnamnesis(
      session.clinicId,
      patientId,
      id,
      actorOf(session),
    );
    deleted = result.ok;
  } catch {
    return { ok: false, reason: "error" };
  }
  if (!deleted) return { ok: false, reason: "error" };
  redirect(`/admin/pacientes/${patientId}` as Route);
}

const LINK_ERRORS: Record<LinkRefusal, string> = {
  not_found: "Não foi possível gerar o link. Tente novamente.",
  no_birth_date: "Preencha a data de nascimento antes de enviar a ficha.",
  no_phone: "Preencha o celular antes de enviar a ficha.",
  pending_link: "Confirme primeiro se este cadastro é da mesma pessoa.",
};

// The WhatsApp message with the link. The code goes after the "#", which
// browsers never send to a server.
async function linkMessage(
  session: PanelContext,
  patientId: string,
  create: () => Promise<LinkResult>,
): Promise<LinkActionResult> {
  try {
    const result = await create();
    if (!result.ok) return { ok: false, message: LINK_ERRORS[result.reason] };
    const patient = await getPatient(session.clinicId, patientId);
    const whatsapp =
      patient?.phone &&
      whatsappLink(
        patient.phone,
        anamnesisLinkText({
          patientName: patient.name,
          clinicName: session.clinic.name,
          url: `${SITE_URL}/${session.clinic.slug}/ficha#${result.code}`,
        }),
      );
    if (whatsapp) return { ok: true, whatsapp };
  } catch {
    // Same answer below: nothing of the error leaves the server.
  }
  return { ok: false, message: LINK_ERRORS.not_found };
}

export async function sendLinkAction(
  patientId: string,
  templateId: string,
): Promise<LinkActionResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, message: READ_ONLY_ERROR };
  if (!validIds(patientId) || !templateSchema.safeParse(templateId).success) {
    return { ok: false, message: LINK_ERRORS.not_found };
  }
  return linkMessage(session, patientId, () =>
    createAnamnesisLink(
      session.clinicId,
      patientId,
      templateId,
      actorOf(session),
      todayInClinic(),
    ),
  );
}

export async function renewLinkAction(
  patientId: string,
  anamnesisId: string,
): Promise<LinkActionResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, message: READ_ONLY_ERROR };
  if (!validIds(patientId, anamnesisId)) {
    return { ok: false, message: LINK_ERRORS.not_found };
  }
  return linkMessage(session, patientId, () =>
    renewAnamnesisLink(
      session.clinicId,
      patientId,
      anamnesisId,
      actorOf(session),
    ),
  );
}

export async function cancelLinkAction(
  patientId: string,
  anamnesisId: string,
): Promise<{ ok: boolean }> {
  const session = await requireAdmin();
  if (!(await isWritable(session))) return { ok: false };
  if (!validIds(patientId, anamnesisId)) return { ok: false };
  try {
    return await cancelAnamnesisLink(
      session.clinicId,
      patientId,
      anamnesisId,
      actorOf(session),
    );
  } catch {
    return { ok: false };
  }
}
