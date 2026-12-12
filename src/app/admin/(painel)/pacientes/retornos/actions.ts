"use server";

import * as z from "zod";

import { revalidatePath } from "next/cache";

import { isWritable, requireAdmin } from "@/modules/auth/session";
import { markReturnContacted } from "@/modules/patients/returns";

// Records the call after the owner opened the patient's WhatsApp from
// "Retornos". The clinic, the author and root come from the session; only the
// patient id travels from the browser.
export async function markReturnContactedAction(
  patientId: unknown,
): Promise<{ ok: boolean }> {
  const session = await requireAdmin();
  if (!(await isWritable(session))) return { ok: false };
  const id = z.uuid().safeParse(patientId);
  if (!id.success) return { ok: false };
  try {
    const ok = await markReturnContacted(session.clinicId, id.data, {
      userId: session.user.id,
      isRoot: session.isRoot,
    });
    if (ok) revalidatePath("/admin/pacientes/retornos");
    return { ok };
  } catch {
    return { ok: false };
  }
}
