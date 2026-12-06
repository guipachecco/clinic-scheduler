import { z } from "zod";

import { getOwnPhoto, photoResponse } from "@/modules/clients/profile";
import { getClientUser, requireClient } from "@/modules/clients/session";

// Her own photo. Signed out is not found (an image never leads to sign-in).
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success || !(await getClientUser())) return photoResponse(null);
  const { ctx } = await requireClient(slug, `/${slug}/perfil`);
  return photoResponse(await getOwnPhoto(ctx, parsed.data));
}
