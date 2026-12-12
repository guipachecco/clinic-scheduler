"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import * as z from "zod";

import type { Actor } from "@/modules/anamnesis/anamnesis";
import {
  getPanelContext,
  isWritable,
  READ_ONLY_ERROR,
  requireAdmin,
  type PanelContext,
} from "@/modules/auth/session";
import type { NoteInput } from "@/modules/clinical-notes/fields";
import {
  addAddendum,
  completeNote,
  createLooseNote,
  deleteNote,
  openNoteForAppointment,
  saveNote,
} from "@/modules/clinical-notes/notes";
import { todayInClinic } from "@/modules/patients/fields";

// Server Actions for the session notes. The texts are health data: nothing
// here logs them, and unexpected errors (whose messages may carry them) never
// reach the client. Save, complete, delete and addendum never redirect to the
// sign-in: the form keeps what was typed when the session is gone.

export type OpenResult = { ok: false; message: string };

export type SaveResult =
  | { ok: true; updatedAt: string }
  | {
      ok: false;
      reason: "session" | "conflict" | "invalid" | "error";
      fieldErrors?: Record<string, string>;
    };

export type CompleteResult =
  | { ok: true }
  | { ok: false; reason: "session" | "conflict" | "incomplete" | "error" };

export type SimpleResult =
  { ok: true } | { ok: false; reason: "session" | "error" };

const idSchema = z.uuid();
const versionSchema = z.string().max(40);

const validIds = (...ids: unknown[]) =>
  ids.every((id) => idSchema.safeParse(id).success);

const actorOf = (session: PanelContext): Actor => ({
  userId: session.user.id,
  isRoot: session.isRoot,
});

const notePath = (patientId: string, id: string) =>
  `/admin/pacientes/${patientId}/evolucoes/${id}` as Route;

// "Registrar evolução" on a completed appointment: opens its note.
export async function openForAppointmentAction(
  appointmentId: string,
): Promise<OpenResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, message: READ_ONLY_ERROR };
  const failure = {
    ok: false,
    message: "Não foi possível abrir a evolução. Tente novamente.",
  } as const;
  if (!validIds(appointmentId)) return failure;
  let result;
  try {
    result = await openNoteForAppointment(
      session.clinicId,
      appointmentId,
      actorOf(session),
    );
  } catch {
    return failure;
  }
  if (!result.ok) return failure;
  redirect(notePath(result.patientId, result.id));
}

export async function createLooseAction(
  patientId: string,
): Promise<OpenResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, message: READ_ONLY_ERROR };
  const failure = {
    ok: false,
    message: "Não foi possível criar a evolução. Tente novamente.",
  } as const;
  if (!validIds(patientId)) return failure;
  let result;
  try {
    result = await createLooseNote(
      session.clinicId,
      patientId,
      actorOf(session),
      todayInClinic(),
    );
  } catch {
    return failure;
  }
  if (!result.ok) {
    return result.reason === "no_professional"
      ? { ok: false, message: "Cadastre ou ative uma profissional." }
      : failure;
  }
  redirect(notePath(patientId, result.id));
}

export async function saveNoteAction(
  patientId: string,
  id: string,
  note: NoteInput,
  expectedUpdatedAt: string,
): Promise<SaveResult> {
  const session = await getPanelContext();
  if (!session) return { ok: false, reason: "session" };
  if (!(await isWritable(session))) return { ok: false, reason: "error" };
  const version = versionSchema.safeParse(expectedUpdatedAt);
  if (!validIds(patientId, id) || !version.success) {
    return { ok: false, reason: "error" };
  }
  try {
    const result = await saveNote(
      session.clinicId,
      patientId,
      id,
      // Checked by saveNote.
      { note, expectedUpdatedAt: version.data },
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

export async function completeNoteAction(
  patientId: string,
  id: string,
  expectedUpdatedAt: string,
): Promise<CompleteResult> {
  const session = await getPanelContext();
  if (!session) return { ok: false, reason: "session" };
  if (!(await isWritable(session))) return { ok: false, reason: "error" };
  const version = versionSchema.safeParse(expectedUpdatedAt);
  if (!validIds(patientId, id) || !version.success) {
    return { ok: false, reason: "error" };
  }
  try {
    const result = await completeNote(
      session.clinicId,
      patientId,
      id,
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
export async function deleteNoteAction(
  patientId: string,
  id: string,
): Promise<SimpleResult> {
  const session = await getPanelContext();
  if (!session) return { ok: false, reason: "session" };
  if (!(await isWritable(session))) return { ok: false, reason: "error" };
  if (!validIds(patientId, id)) return { ok: false, reason: "error" };
  let deleted = false;
  try {
    deleted = (
      await deleteNote(session.clinicId, patientId, id, actorOf(session))
    ).ok;
  } catch {
    return { ok: false, reason: "error" };
  }
  if (!deleted) return { ok: false, reason: "error" };
  redirect(`/admin/pacientes/${patientId}` as Route);
}

export async function addAddendumAction(
  patientId: string,
  id: string,
  body: string,
): Promise<SimpleResult> {
  const session = await getPanelContext();
  if (!session) return { ok: false, reason: "session" };
  if (!(await isWritable(session))) return { ok: false, reason: "error" };
  if (!validIds(patientId, id)) return { ok: false, reason: "error" };
  try {
    const result = await addAddendum(
      session.clinicId,
      patientId,
      id,
      body,
      actorOf(session),
    );
    return result.ok ? { ok: true } : { ok: false, reason: "error" };
  } catch {
    return { ok: false, reason: "error" };
  }
}
