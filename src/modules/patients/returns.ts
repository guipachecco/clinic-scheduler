import "server-only";

import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  notExists,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { DateTime } from "luxon";

import { inClinic, type Tx } from "@/db/client";
import {
  appointments,
  auditLogs,
  clinics,
  patients,
  returnContacts,
  services,
} from "@/db/schema";
import { extraPricesSql } from "@/modules/appointments/extras";

// "Retornos" (design 2026-12-03, item 8): patients whose suggested return
// (services.return_after_days, counted from her last completed visit) is
// overdue or due within RETURN_AHEAD_DAYS, with nothing booked ahead. The
// clinic calls her from its own WhatsApp (free, never automatic) and the call
// is recorded; a completed visit she books up to 30 days after a call counts
// in the month's estimated recovered value.

export const RETURN_AHEAD_DAYS = 7;
// A call counts for a booking made up to this many days after it.
const CALL_WINDOW = sql.raw("interval '30 days'");

export type DueReturn = {
  patientId: string;
  name: string;
  nickname: string | null;
  phone: string | null;
  lastVisitAt: Date;
  serviceName: string;
  // The clinic-local day the return is due, yyyy-mm-dd.
  dueOn: string;
  lastContactAt: Date | null;
};

async function clinicZone(tx: Tx, clinicId: string): Promise<string | null> {
  const [row] = await tx
    .select({ timezone: clinics.timezone })
    .from(clinics)
    .where(eq(clinics.id, clinicId));
  return row?.timezone ?? null;
}

// Overdue first. shortcut: capped at 200 rows like "Clientes sumidas", enough
// for one clinic's list.
export async function listDueReturns(
  clinicId: string,
  now: Date = new Date(),
): Promise<DueReturn[]> {
  const ahead = alias(appointments, "ahead");
  return inClinic(clinicId, async (tx) => {
    const zone = await clinicZone(tx, clinicId);
    if (!zone) return [];
    const until = DateTime.fromJSDate(now, { zone })
      .plus({ days: RETURN_AHEAD_DAYS })
      .toISODate();
    const last = tx
      .selectDistinctOn([appointments.patientId], {
        patientId: appointments.patientId,
        startsAt: appointments.startsAt,
        serviceName: appointments.serviceName,
        returnAfterDays: services.returnAfterDays,
      })
      .from(appointments)
      .innerJoin(
        services,
        and(
          eq(services.clinicId, appointments.clinicId),
          eq(services.id, appointments.serviceId),
        ),
      )
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          eq(appointments.status, "completed"),
        ),
      )
      .orderBy(appointments.patientId, sql`${appointments.startsAt} desc`)
      .as("last_visit");
    const dueOn = sql`((${last.startsAt} at time zone ${zone})::date + ${last.returnAfterDays})`;
    return tx
      .select({
        patientId: patients.id,
        name: patients.name,
        nickname: patients.nickname,
        phone: patients.phone,
        lastVisitAt: last.startsAt,
        serviceName: last.serviceName,
        dueOn: sql<string>`to_char(${dueOn}, 'YYYY-MM-DD')`,
        lastContactAt: sql<Date | null>`(
          select max(rc.contacted_at) from return_contacts rc
          where rc.clinic_id = ${patients.clinicId} and rc.patient_id = ${patients.id}
        )`.mapWith((value: string | Date | null) =>
          value === null ? null : new Date(value),
        ),
      })
      .from(patients)
      .innerJoin(last, eq(last.patientId, patients.id))
      .where(
        and(
          eq(patients.clinicId, clinicId),
          isNull(patients.anonymizedAt),
          isNull(patients.pendingLinkPatientId),
          eq(patients.noReturnContact, false),
          sql`${last.returnAfterDays} is not null`,
          sql`${dueOn} <= ${until}::date`,
          notExists(
            tx
              .select({ one: sql`1` })
              .from(ahead)
              .where(
                and(
                  eq(ahead.clinicId, clinicId),
                  eq(ahead.patientId, patients.id),
                  inArray(ahead.status, ["requested", "confirmed"]),
                  gte(ahead.startsAt, now),
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(dueOn), asc(patients.id))
      .limit(200);
  });
}

// Records that the clinic called her about her return. False for root (who
// only reads), for a patient of another clinic, anonymized, or who asked not
// to be called.
export async function markReturnContacted(
  clinicId: string,
  patientId: string,
  actor: { userId: string; isRoot: boolean },
  now: Date = new Date(),
): Promise<boolean> {
  if (actor.isRoot) return false;
  return inClinic(clinicId, async (tx) => {
    const [patient] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(
        and(
          eq(patients.id, patientId),
          eq(patients.clinicId, clinicId),
          isNull(patients.anonymizedAt),
          eq(patients.noReturnContact, false),
        ),
      );
    if (!patient) return false;
    await tx.insert(returnContacts).values({
      clinicId,
      patientId,
      contactedAt: now,
      createdByUserId: actor.userId,
    });
    await tx.insert(auditLogs).values({
      clinicId,
      actorType: "admin",
      actorUserId: actor.userId,
      action: "patient.return_contacted",
      entityType: "patient",
      entityId: patientId,
      changes: { channel: "whatsapp_manual", contactedAt: now.toISOString() },
    });
    return true;
  });
}

// The completed visits of the current month (clinic time) booked up to 30
// days after a call, each counted once. Value: today's price of the service
// and its extras; a package session counts zero (already paid). Estimated:
// it does not prove the call brought her back.
export async function recoveredThisMonth(
  clinicId: string,
  now: Date = new Date(),
): Promise<{ cents: number; count: number }> {
  return inClinic(clinicId, async (tx) => {
    const zone = await clinicZone(tx, clinicId);
    if (!zone) return { cents: 0, count: 0 };
    const month = DateTime.fromJSDate(now, { zone }).startOf("month");
    const [row] = await tx
      .select({
        count: sql<number>`count(*)::int`,
        cents: sql<number>`coalesce(sum(
          case when exists (
            select 1 from sale_sessions ss where ss.appointment_id = ${appointments.id}
          ) then 0
          else coalesce(${services.priceCents}, 0) + (${extraPricesSql} ->> 'cents')::int
          end
        ), 0)::int`,
      })
      .from(appointments)
      .innerJoin(
        services,
        and(
          eq(services.clinicId, appointments.clinicId),
          eq(services.id, appointments.serviceId),
        ),
      )
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          eq(appointments.status, "completed"),
          gte(appointments.startsAt, month.toJSDate()),
          lt(appointments.startsAt, month.plus({ months: 1 }).toJSDate()),
          sql`exists (
            select 1 from return_contacts rc
            where rc.clinic_id = ${appointments.clinicId}
              and rc.patient_id = ${appointments.patientId}
              and rc.contacted_at <= ${appointments.createdAt}
              and rc.contacted_at >= ${appointments.createdAt} - ${CALL_WINDOW}
          )`,
        ),
      );
    return { cents: row?.cents ?? 0, count: row?.count ?? 0 };
  });
}
