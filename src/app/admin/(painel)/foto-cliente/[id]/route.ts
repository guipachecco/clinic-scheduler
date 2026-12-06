import { z } from "zod";

import { requireAdmin } from "@/modules/auth/session";
import { getClientPhoto, photoResponse } from "@/modules/clients/profile";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { clinicId } = await requireAdmin();
  const id = z.uuid().safeParse((await params).id);
  return photoResponse(
    id.success ? await getClientPhoto(clinicId, id.data) : null,
  );
}
