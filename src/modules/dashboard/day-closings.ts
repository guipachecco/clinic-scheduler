import "server-only";

import { and, eq } from "drizzle-orm";
import { DateTime } from "luxon";

import { inClinic } from "@/db/client";
import { dayClosings } from "@/db/schema";
import { listCash } from "@/modules/finance/reports";

import { drawerCash } from "./closing";

// "Ponto final do dia" on record. The clinicId always comes from the session.

export type DayClosing = {
  countedCents: number | null;
  // Counted minus expected when she closed; null when nobody counted.
  drawerCents: number | null;
};

const toClosing = (row: {
  countedCents: number | null;
  expectedCents: number | null;
}): DayClosing => ({
  countedCents: row.countedCents,
  drawerCents:
    row.countedCents === null || row.expectedCents === null
      ? null
      : row.countedCents - row.expectedCents,
});

export async function getDayClosing(
  clinicId: string,
  day: string,
): Promise<DayClosing | null> {
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .select({
        countedCents: dayClosings.countedCents,
        expectedCents: dayClosings.expectedCents,
      })
      .from(dayClosings)
      .where(
        and(eq(dayClosings.clinicId, clinicId), eq(dayClosings.closedOn, day)),
      ),
  );
  return row ? toClosing(row) : null;
}

// Closes the day, or closes it again with a new count. What the drawer should
// hold is worked out here, never taken from the browser.
export async function closeDay(
  clinicId: string,
  day: string,
  countedCents: number | null,
  userId: string,
): Promise<DayClosing> {
  const expectedCents =
    countedCents === null
      ? null
      : drawerCash(
          await listCash(clinicId, {
            from: day,
            to: DateTime.fromISO(day).plus({ days: 1 }).toISODate()!,
          }),
        );
  const values = { countedCents, expectedCents, closedByUserId: userId };
  await inClinic(clinicId, (tx) =>
    tx
      .insert(dayClosings)
      .values({ clinicId, closedOn: day, ...values })
      .onConflictDoUpdate({
        target: [dayClosings.clinicId, dayClosings.closedOn],
        set: { ...values, updatedAt: new Date() },
      }),
  );
  return toClosing(values);
}
