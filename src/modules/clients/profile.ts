import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { asClient, inClinic, platformDb, type ClientScope } from "@/db/client";
import { patients, userPhotos, users } from "@/db/schema";
import { reencodeImage } from "@/modules/media/reencode";
import { consumeRateLimit } from "@/modules/platform/rate-limit";

// The client's own profile: photo and account name. Her record in each clinic
// (patients) is never changed here. The user id always comes from the session.

const MAX_SIDE = 256;
const PHOTO_LIMIT = { window: 60 * 10, max: 10 };

export async function getProfile(
  ctx: ClientScope,
): Promise<{ phone: string | null; photoId: string | null }> {
  return asClient(ctx, async (tx) => {
    const [record] = await tx
      .select({ phone: patients.phone })
      .from(patients)
      .where(eq(patients.id, ctx.patientId));
    const [photo] = await tx
      .select({ id: userPhotos.id })
      .from(userPhotos)
      .where(eq(userPhotos.userId, ctx.userId));
    return { phone: record?.phone ?? null, photoId: photo?.id ?? null };
  });
}

export async function saveUserPhoto(
  ctx: ClientScope,
  input: { bytes: Buffer; mimeType: string },
): Promise<{ ok: true; photoId: string } | { ok: false; formError: string }> {
  if (!(await consumeRateLimit(`profile-photo:${ctx.userId}`, PHOTO_LIMIT))) {
    return {
      ok: false,
      formError: "Muitas trocas de foto. Tente de novo em alguns minutos.",
    };
  }
  const encoded = await reencodeImage(input, {
    maxSide: MAX_SIDE,
    quality: 80,
  });
  if (!encoded.ok) return encoded;
  const values = {
    id: randomUUID(),
    data: encoded.image.data,
    byteSize: encoded.image.data.length,
  };
  await asClient(ctx, (tx) =>
    tx
      .insert(userPhotos)
      .values({ userId: ctx.userId, ...values })
      .onConflictDoUpdate({
        target: userPhotos.userId,
        set: { ...values, updatedAt: new Date() },
      }),
  );
  return { ok: true, photoId: values.id };
}

export async function removeUserPhoto(ctx: ClientScope): Promise<void> {
  await asClient(ctx, (tx) =>
    tx.delete(userPhotos).where(eq(userPhotos.userId, ctx.userId)),
  );
}

export async function getOwnPhoto(
  ctx: ClientScope,
  id: string,
): Promise<Buffer | null> {
  const [row] = await asClient(ctx, (tx) =>
    tx
      .select({ data: userPhotos.data })
      .from(userPhotos)
      .where(and(eq(userPhotos.id, id), eq(userPhotos.userId, ctx.userId))),
  );
  return row?.data ?? null;
}

// For the panel: row-level security (migration 0049) returns it only to a
// clinic with a confirmed record of that account.
export async function getClientPhoto(
  clinicId: string,
  id: string,
): Promise<Buffer | null> {
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .select({ data: userPhotos.data })
      .from(userPhotos)
      .where(eq(userPhotos.id, id)),
  );
  return row?.data ?? null;
}

export async function renameClient(userId: string, name: string) {
  await platformDb
    .update(users)
    .set({ name })
    .where(and(eq(users.id, userId), eq(users.role, "client")));
}

export function photoResponse(data: Buffer | null): Response {
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
