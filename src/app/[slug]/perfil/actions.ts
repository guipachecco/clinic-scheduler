"use server";

import { revalidatePath } from "next/cache";

import { findPgError } from "@/db/errors";
import { logger } from "@/lib/logger";
import { fieldErrorsOf, profileNameSchema } from "@/modules/clients/forms";
import {
  removeUserPhoto,
  renameClient,
  saveUserPhoto,
} from "@/modules/clients/profile";
import { requireClient } from "@/modules/clients/session";

// Nothing here logs personal data; unexpected errors become a generic message.

export type ProfileResult = { ok: true } | { ok: false; error: string };

const GENERIC_ERROR = "Não foi possível salvar. Tente novamente.";
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function failed(error: unknown): ProfileResult {
  logger.error("client profile failed", { code: findPgError(error)?.code });
  return { ok: false, error: GENERIC_ERROR };
}

export async function uploadPhoto(
  slug: string,
  formData: FormData,
): Promise<ProfileResult> {
  const { ctx } = await requireClient(slug, `/${slug}/perfil`);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Escolha uma imagem." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "A foto deve ter no máximo 10 MB." };
  }
  try {
    const result = await saveUserPhoto(ctx, {
      bytes: Buffer.from(await file.arrayBuffer()),
      mimeType: file.type,
    });
    if (!result.ok) return { ok: false, error: result.formError };
  } catch (error) {
    return failed(error);
  }
  revalidatePath(`/${slug}/perfil`);
  return { ok: true };
}

export async function removePhoto(slug: string): Promise<ProfileResult> {
  const { ctx } = await requireClient(slug, `/${slug}/perfil`);
  try {
    await removeUserPhoto(ctx);
  } catch (error) {
    return failed(error);
  }
  revalidatePath(`/${slug}/perfil`);
  return { ok: true };
}

export async function saveName(
  slug: string,
  input: unknown,
): Promise<ProfileResult> {
  const { ctx } = await requireClient(slug, `/${slug}/perfil`);
  const parsed = profileNameSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: fieldErrorsOf(parsed.error).name ?? GENERIC_ERROR,
    };
  }
  try {
    await renameClient(ctx.userId, parsed.data.name);
  } catch (error) {
    return failed(error);
  }
  revalidatePath(`/${slug}/perfil`);
  return { ok: true };
}
