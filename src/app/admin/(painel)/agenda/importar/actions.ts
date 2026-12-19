"use server";

import * as z from "zod";

import { MAX_BYTES, fetchCalendar } from "@/modules/agenda-import/fetch-link";
import { MAX_EVENTS, readCalendar } from "@/modules/agenda-import/ics";
import type { LinkReason } from "@/modules/agenda-import/link";
import {
  buildReview,
  checkRows,
  type ReviewRow,
} from "@/modules/agenda-import/review";
import { importAgenda, type ImportResult } from "@/modules/agenda-import/run";
import {
  undoAgendaImport,
  type UndoResult,
} from "@/modules/agenda-import/undo";
import {
  isWritable,
  READ_ONLY_ERROR,
  requireAdmin,
} from "@/modules/auth/session";
import { normalizeBrPhone } from "@/modules/patients/fields";
import {
  listActiveProfessionals,
  type ProfessionalOption,
} from "@/modules/professionals/professionals";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

// Server Actions of "Importar agenda do celular". Each one checks the session
// and write access first, trusts nothing the browser sends back (rows are
// parsed and capped at the file limit, so the agenda lock never covers an
// unbounded list) and turns any thrown error into a message in Portuguese.

const READ_ERROR = "Não foi possível ler sua agenda. Tente novamente.";
const CHECK_ERROR = "Não foi possível conferir a lista. Tente novamente.";
const IMPORT_ERROR = "Não foi possível importar. Nada entrou na sua agenda.";
const UNDO_ERROR = "Não foi possível desfazer. Tente novamente.";
const TIME_ERROR = "Um horário ficou inválido. Confira o início e o fim.";

export type ReadResult =
  | {
      ok: true;
      rows: ReviewRow[];
      services: { id: string; name: string; durationMinutes: number }[];
      professionals: ProfessionalOption[];
      professionalId: string;
      total: number;
      truncated: boolean;
    }
  | { ok: false; reason: LinkReason | "not_ics" | "empty" }
  | { ok: false; formError: string };

export type CheckResult =
  { ok: true; rows: ReviewRow[] } | { ok: false; formError: string };

const rowSchema = z.object({
  uid: z.string().min(1).max(1000),
  startsAt: z.string().max(40),
  endsAt: z.string().max(40),
  original: z.string().max(5000),
  name: z.string().max(200),
  // A phone the screen could not read goes in as no phone.
  phone: z
    .string()
    .max(40)
    .nullable()
    .transform((phone) => (phone ? normalizeBrPhone(phone) : null)),
  serviceId: z.uuid().nullable(),
  patientId: z.uuid().nullable(),
  patientChoices: z
    .array(z.object({ id: z.uuid(), name: z.string().max(200) }))
    .max(50),
  checked: z.boolean(),
  problem: z.enum([
    "none",
    "missing_service",
    "missing_name",
    "choose_patient",
    "conflict",
    "already_imported",
    "all_day",
  ]),
  conflictWith: z.string().max(200).nullable(),
  outsideHours: z.boolean(),
});
const rowsSchema = z.array(rowSchema).max(MAX_EVENTS);

// checkRows throws "Horário inválido." for a bad or reversed time.
const failure = (error: unknown, fallback: string) => ({
  ok: false as const,
  formError:
    error instanceof Error && error.message === "Horário inválido."
      ? TIME_ERROR
      : fallback,
});

async function review(
  clinicId: string,
  text: string,
  professionalId: unknown,
): Promise<ReadResult> {
  const now = new Date();
  const read = readCalendar(text, { now, timezone: CLINIC_TIME_ZONE });
  if (!read.ok) return read;
  const professionals = await listActiveProfessionals(clinicId);
  // The clinic's default professional unless she picked another active one.
  const professional =
    professionals.find((p) => p.id === professionalId) ?? professionals[0];
  if (!professional) return { ok: false, formError: READ_ERROR };
  const { rows, services } = await buildReview(clinicId, read.events, {
    professionalId: professional.id,
    now,
  });
  return {
    ok: true,
    rows,
    services,
    professionals,
    professionalId: professional.id,
    total: read.total,
    truncated: read.truncated,
  };
}

export async function readLinkAction(
  link: string,
  professionalId?: string,
): Promise<ReadResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, formError: READ_ONLY_ERROR };
  if (typeof link !== "string" || link.length > 2000) {
    return { ok: false, reason: "invalid" };
  }
  try {
    const fetched = await fetchCalendar(link);
    if (!fetched.ok) return fetched;
    return await review(session.clinicId, fetched.text, professionalId);
  } catch {
    return { ok: false, formError: READ_ERROR };
  }
}

export async function readFileAction(form: FormData): Promise<ReadResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, formError: READ_ONLY_ERROR };
  const file = form.get("file");
  if (!(file instanceof File)) return { ok: false, reason: "not_ics" };
  if (file.size > MAX_BYTES) return { ok: false, reason: "too_big" };
  try {
    return await review(
      session.clinicId,
      await file.text(),
      form.get("professionalId"),
    );
  } catch {
    return { ok: false, formError: READ_ERROR };
  }
}

export async function recheckAction(
  rows: ReviewRow[],
  professionalId: string,
): Promise<CheckResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, formError: READ_ONLY_ERROR };
  const parsed = rowsSchema.safeParse(rows);
  if (!parsed.success || !z.uuid().safeParse(professionalId).success) {
    return { ok: false, formError: CHECK_ERROR };
  }
  try {
    return {
      ok: true,
      rows: await checkRows(session.clinicId, parsed.data, { professionalId }),
    };
  } catch (error) {
    return failure(error, CHECK_ERROR);
  }
}

type ImportInput = {
  rows: ReviewRow[];
  professionalId: string;
  reminders: boolean;
};

export async function importAction(input: ImportInput): Promise<ImportResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, formError: READ_ONLY_ERROR };
  const parsed = z
    .object({
      rows: rowsSchema,
      professionalId: z.uuid(),
      reminders: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, formError: IMPORT_ERROR };
  try {
    // Rows go in the order received: importAgenda matches them by position.
    return await importAgenda(session.clinicId, session.user.id, parsed.data);
  } catch (error) {
    return failure(error, IMPORT_ERROR);
  }
}

export async function undoAction(
  importId: string,
): Promise<UndoResult | { ok: false; formError: string }> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, formError: READ_ONLY_ERROR };
  if (!z.uuid().safeParse(importId).success) {
    return { ok: false, reason: "not_found" };
  }
  try {
    return await undoAgendaImport(session.clinicId, importId, session.user.id);
  } catch {
    return { ok: false, formError: UNDO_ERROR };
  }
}
