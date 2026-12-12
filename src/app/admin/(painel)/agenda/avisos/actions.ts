"use server";

import * as z from "zod";

import { revalidatePath } from "next/cache";

import {
  getPanelContext,
  isWritable,
  requireAdmin,
} from "@/modules/auth/session";
import { setWhatsappReminders } from "@/modules/clinic-page/panel";
import { markReminded } from "@/modules/reminders/manual";

// Marks the reminder of one appointment as sent, after the owner opened its
// WhatsApp conversation from the queue. The clinic and the author come from
// the session; only the appointment id travels from the browser.
export async function markRemindedAction(
  appointmentId: unknown,
): Promise<{ ok: boolean }> {
  const session = await requireAdmin();
  if (!(await isWritable(session))) return { ok: false };
  const id = z.uuid().safeParse(appointmentId);
  if (!id.success) return { ok: false };
  try {
    return {
      ok: await markReminded(session.clinicId, id.data, session.user.id),
    };
  } catch {
    return { ok: false };
  }
}

// The owner turns the automatic WhatsApp reminder of her clinic on or off.
export async function setWhatsappRemindersAction(
  on: unknown,
): Promise<{ ok: boolean }> {
  const ctx = await getPanelContext();
  if (!ctx || typeof on !== "boolean") return { ok: false };
  if (!(await isWritable(ctx))) return { ok: false };
  try {
    await setWhatsappReminders(ctx.clinicId, on);
  } catch {
    return { ok: false };
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
