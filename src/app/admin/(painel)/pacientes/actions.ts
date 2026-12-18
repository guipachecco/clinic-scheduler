"use server";

import * as z from "zod";

import {
  isWritable,
  READ_ONLY_ERROR,
  requireAdmin,
} from "@/modules/auth/session";
import {
  patientFormSchema,
  type PatientFormInput,
} from "@/modules/patients/fields";
import { confirmLink, rejectLink } from "@/modules/patients/links";
import {
  anonymizePatient,
  createPatient,
  enableUpcomingReminders,
  searchPatients,
  updatePatient,
  type PatientCursor,
  type PatientListItem,
} from "@/modules/patients/patients";

// Server Actions for the patient registry. Each one checks the session first.
// Nothing here logs patient data, and unexpected errors (whose messages may
// carry patient values) never reach the client: they become a generic message.

const GENERIC_ERROR = "Não foi possível salvar. Tente novamente.";

// Success is returned (never a redirect) so the client can tell it apart from
// a failure and navigate itself.
export type SaveResult =
  | { ok: true; id: string; remindersOffer?: number }
  | {
      ok: false;
      fieldErrors: Partial<Record<keyof PatientFormInput, string>>;
      existingPatientId?: string;
      formError?: string;
    };

type SaveFailure = Extract<SaveResult, { ok: false }>;

export type SearchResult = {
  items: PatientListItem[];
  next?: PatientCursor;
  error?: string;
};

export type AnonymizeResult = { ok: true } | { ok: false; message: string };

const searchSchema = z.object({
  term: z.string().max(100),
  includeAnonymized: z.boolean().optional(),
  after: z
    .object({
      nameNormalized: z.string().max(200),
      id: z.uuid(),
    })
    .optional(),
});

const idSchema = z.uuid();

function parseForm(
  input: unknown,
):
  | { ok: true; values: z.output<typeof patientFormSchema> }
  | { ok: false; result: SaveFailure } {
  const parsed = patientFormSchema.safeParse(input);
  if (parsed.success) return { ok: true, values: parsed.data };
  const fieldErrors: SaveFailure["fieldErrors"] = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] as keyof PatientFormInput | undefined;
    if (key && !(key in fieldErrors)) fieldErrors[key] = issue.message;
  }
  return { ok: false, result: { ok: false, fieldErrors } };
}

export async function searchPatientsAction(input: {
  term: string;
  after?: PatientCursor;
  includeAnonymized?: boolean;
}): Promise<SearchResult> {
  const { clinicId } = await requireAdmin();
  const parsed = searchSchema.safeParse(input);
  if (!parsed.success) {
    return { items: [], error: "Busca inválida. Tente novamente." };
  }
  try {
    return await searchPatients(clinicId, parsed.data);
  } catch {
    return { items: [], error: "Não foi possível buscar. Tente novamente." };
  }
}

export async function createPatientAction(
  input: PatientFormInput,
): Promise<SaveResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session))) {
    return { ok: false, fieldErrors: {}, formError: READ_ONLY_ERROR };
  }
  const parsed = parseForm(input);
  if (!parsed.ok) return parsed.result;

  let result;
  try {
    result = await createPatient(
      session.clinicId,
      parsed.values,
      session.user.id,
    );
  } catch {
    return { ok: false, fieldErrors: {}, formError: GENERIC_ERROR };
  }
  if (!result.ok) return result;
  return { ok: true, id: result.id };
}

export async function updatePatientAction(
  id: string,
  input: PatientFormInput,
): Promise<SaveResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session))) {
    return { ok: false, fieldErrors: {}, formError: READ_ONLY_ERROR };
  }
  if (!idSchema.safeParse(id).success) {
    return { ok: false, fieldErrors: {}, formError: GENERIC_ERROR };
  }
  const parsed = parseForm(input);
  if (!parsed.ok) return parsed.result;

  let result;
  try {
    result = await updatePatient(
      session.clinicId,
      id,
      parsed.values,
      session.user.id,
    );
  } catch {
    return { ok: false, fieldErrors: {}, formError: GENERIC_ERROR };
  }
  if (!result.ok) {
    const empty = Object.keys(result.fieldErrors).length === 0;
    return empty
      ? { ...result, formError: "Paciente não encontrado." }
      : result;
  }
  return { ok: true, id: result.id, remindersOffer: result.remindersOffer };
}

// "Ligar lembretes": after a phone was added to a patient who had none.
export async function enableRemindersAction(
  patientId: string,
): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  const session = await requireAdmin();
  if (!(await isWritable(session))) {
    return { ok: false, message: READ_ONLY_ERROR };
  }
  if (!idSchema.safeParse(patientId).success) {
    return { ok: false, message: GENERIC_ERROR };
  }
  try {
    const count = await enableUpcomingReminders(
      session.clinicId,
      patientId,
      session.user.id,
    );
    return { ok: true, count };
  } catch {
    return { ok: false, message: GENERIC_ERROR };
  }
}

const ANONYMIZE_ERRORS = {
  not_found: "Paciente não encontrado.",
  has_future_appointments:
    "Este paciente tem consultas futuras. Cancele-as antes de anonimizar.",
  has_clinical_record:
    "Esta paciente tem prontuário concluído. A clínica precisa avaliar o pedido antes de apagar os dados.",
} as const;

export async function anonymizePatientAction(
  id: string,
  confirmation: string,
): Promise<AnonymizeResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, message: READ_ONLY_ERROR };
  if (!idSchema.safeParse(id).success || confirmation !== "ANONIMIZAR") {
    return { ok: false, message: "Confirmação inválida." };
  }
  let result;
  try {
    result = await anonymizePatient(session.clinicId, id, session.user.id);
  } catch {
    return {
      ok: false,
      message: "Não foi possível anonimizar. Tente novamente.",
    };
  }
  if (!result.ok) {
    return {
      ok: false,
      message: ANONYMIZE_ERRORS[result.reason],
    };
  }
  return { ok: true };
}

export type LinkResult = { ok: true } | { ok: false; message: string };

const LINK_ERROR = "Não foi possível salvar. Tente novamente.";
const LINK_NOT_FOUND = "Este aviso não está mais pendente. Atualize a página.";

// "É a mesma": the online signup is the existing patient.
export async function confirmLinkAction(
  provisionalId: string,
): Promise<LinkResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, message: READ_ONLY_ERROR };
  if (!idSchema.safeParse(provisionalId).success) {
    return { ok: false, message: LINK_NOT_FOUND };
  }
  let result;
  try {
    result = await confirmLink(
      session.clinicId,
      provisionalId,
      session.user.id,
    );
  } catch {
    return { ok: false, message: LINK_ERROR };
  }
  if (result.ok) return result;
  return {
    ok: false,
    message:
      result.reason === "existing_has_account"
        ? "Esta ficha já está ligada a outra conta online. Não dá para juntar."
        : LINK_NOT_FOUND,
  };
}

// "Não é": the online signup becomes a patient of its own.
export async function rejectLinkAction(
  provisionalId: string,
): Promise<LinkResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session)))
    return { ok: false, message: READ_ONLY_ERROR };
  if (!idSchema.safeParse(provisionalId).success) {
    return { ok: false, message: LINK_NOT_FOUND };
  }
  let result;
  try {
    result = await rejectLink(session.clinicId, provisionalId, session.user.id);
  } catch {
    return { ok: false, message: LINK_ERROR };
  }
  if (result.ok) return result;
  return {
    ok: false,
    message:
      result.reason === "same_name_and_phone"
        ? "As duas fichas têm o mesmo nome e celular. Ajuste o nome da ficha nova antes de concluir."
        : LINK_NOT_FOUND,
  };
}
