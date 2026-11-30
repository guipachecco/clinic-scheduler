"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { requireRoot } from "@/modules/auth/session";
import { dateField, issuesToFieldErrors } from "@/modules/finance/fields";
import {
  addAnnouncement,
  deleteAnnouncement,
} from "@/modules/platform/announcements";
import { logRootAction } from "@/modules/platform/root-audit";

// Root only: notices shown at the top of every clinic's panel.

export type AnnouncementResult = {
  ok: boolean;
  fieldErrors?: Record<string, string>;
  formError?: string;
};

const ERROR = "Não foi possível salvar. Tente novamente.";

const schema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Escreva o título.")
    .max(80, "No máximo 80 letras."),
  body: z
    .string()
    .trim()
    .min(1, "Escreva o aviso.")
    .max(400, "No máximo 400 letras."),
  tone: z.enum(["info", "warning"]),
  endsOn: z.union([dateField(), z.literal("")]),
});

export async function addAnnouncementAction(
  input: z.input<typeof schema>,
): Promise<AnnouncementResult> {
  const session = await requireRoot();
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  const { title, body, tone, endsOn } = parsed.data;
  let id: string;
  try {
    id = await addAnnouncement({ title, body, tone, endsOn: endsOn || null });
  } catch {
    return { ok: false, formError: ERROR };
  }
  await logRootAction({
    userId: session.user.id,
    action: "announcement.added",
    entityType: "announcement",
    entityId: id,
    changes: { title, tone, endsOn: endsOn || null },
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function deleteAnnouncementAction(
  id: string,
): Promise<AnnouncementResult> {
  const session = await requireRoot();
  if (!z.uuid().safeParse(id).success) return { ok: false, formError: ERROR };
  try {
    await deleteAnnouncement(id);
  } catch {
    return { ok: false, formError: ERROR };
  }
  await logRootAction({
    userId: session.user.id,
    action: "announcement.deleted",
    entityType: "announcement",
    entityId: id,
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}
