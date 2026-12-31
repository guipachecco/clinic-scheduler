"use server";

import { DateTime } from "luxon";
import { revalidatePath } from "next/cache";
import * as z from "zod";

import {
  getPanelContext,
  isWritable,
  moduleActive,
  READ_ONLY_ERROR,
} from "@/modules/auth/session";
import { closeDay, type DayClosing } from "@/modules/dashboard/day-closings";
import { todayLocal } from "@/modules/schedule/time";

const FAILED = "Não foi possível fechar o dia. Tente de novo.";

const schema = z.object({
  day: z.iso.date(),
  // The integer column's limit.
  countedCents: z.int().min(0).max(2_147_483_647).nullable(),
});

export async function closeDayAction(
  input: unknown,
): Promise<
  { ok: true; closing: DayClosing } | { ok: false; formError: string }
> {
  const ctx = await getPanelContext();
  if (!ctx) return { ok: false, formError: FAILED };
  if (!(await isWritable(ctx)))
    return { ok: false, formError: READ_ONLY_ERROR };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, formError: FAILED };
  // Today, or yesterday when she closes past midnight.
  const today = todayLocal();
  const { day, countedCents } = parsed.data;
  if (
    day !== today &&
    day !== DateTime.fromISO(today).minus({ days: 1 }).toISODate()
  )
    return { ok: false, formError: FAILED };
  let closing: DayClosing;
  try {
    closing = await closeDay(
      ctx.clinicId,
      day,
      moduleActive(ctx, "finance") ? countedCents : null,
      ctx.user.id,
    );
  } catch {
    return { ok: false, formError: FAILED };
  }
  revalidatePath("/admin");
  return { ok: true, closing };
}
