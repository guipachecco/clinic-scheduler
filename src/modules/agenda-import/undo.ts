import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { inClinic } from "@/db/client";
import { agendaImports, appointments, auditLogs, patients } from "@/db/schema";
import { lockAgenda } from "@/modules/appointments/appointments";

// Undoes a calendar import inside its 24 hours. Only what is still as the
// import left it goes away: confirmed appointments with no other history, and
// the new patients nobody else uses. Each delete runs in its own savepoint,
// so a foreign key (payment, sale, note, ...) just means "kept". audit_logs
// get ids and counts only.

export type UndoResult =
  | {
      ok: true;
      removedAppointments: number;
      keptAppointments: number;
      removedPatients: number;
      keptPatients: number;
    }
  | { ok: false; reason: "not_found" | "expired" | "already_undone" };

// Raw SQLSTATE of a foreign key violation (the driver may wrap the error).
function isForeignKeyViolation(error: unknown): boolean {
  for (let e = error as { code?: string; cause?: unknown } | undefined; e;) {
    if (e.code === "23503") return true;
    e = e.cause as typeof e;
  }
  return false;
}

export async function undoAgendaImport(
  clinicId: string,
  importId: string,
  actorUserId: string,
  now: Date = new Date(),
): Promise<UndoResult> {
  return inClinic(clinicId, async (tx): Promise<UndoResult> => {
    await lockAgenda(tx, clinicId);
    const [row] = await tx
      .select({
        undoUntil: agendaImports.undoUntil,
        undoneAt: agendaImports.undoneAt,
      })
      .from(agendaImports)
      .where(
        and(
          eq(agendaImports.id, importId),
          eq(agendaImports.clinicId, clinicId),
        ),
      )
      .for("update");
    if (!row) return { ok: false, reason: "not_found" };
    if (row.undoneAt) return { ok: false, reason: "already_undone" };
    if (now > row.undoUntil) return { ok: false, reason: "expired" };

    // Confirmed, and no audit entry beyond the import itself and reminders.
    const candidates = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          eq(appointments.importId, importId),
          eq(appointments.status, "confirmed"),
          sql`not exists (select 1 from ${auditLogs} where ${auditLogs.clinicId} = ${clinicId} and ${auditLogs.entityType} = 'appointment' and ${auditLogs.entityId} = ${appointments.id} and ${auditLogs.action} not in ('appointment.imported', 'appointment.reminder_sent'))`,
        ),
      );
    const [{ total }] = (await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          eq(appointments.importId, importId),
        ),
      )) as [{ total: number }];

    let removedAppointments = 0;
    for (const { id } of candidates) {
      try {
        await tx.transaction((sp) =>
          sp
            .delete(appointments)
            .where(
              and(eq(appointments.id, id), eq(appointments.clinicId, clinicId)),
            ),
        );
        removedAppointments += 1;
      } catch (error) {
        if (!isForeignKeyViolation(error)) throw error;
      }
    }

    // New patients of this import: no online account, no provisional record
    // pointing at her (that one is a restrict foreign key, so kept too).
    const newPatients = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, clinicId),
          eq(patients.importId, importId),
          isNull(patients.userId),
        ),
      );
    const [{ allNew }] = (await tx
      .select({ allNew: sql<number>`count(*)::int` })
      .from(patients)
      .where(
        and(eq(patients.clinicId, clinicId), eq(patients.importId, importId)),
      )) as [{ allNew: number }];
    let removedPatients = 0;
    for (const { id } of newPatients) {
      try {
        await tx.transaction((sp) =>
          sp
            .delete(patients)
            .where(and(eq(patients.id, id), eq(patients.clinicId, clinicId))),
        );
        removedPatients += 1;
      } catch (error) {
        if (!isForeignKeyViolation(error)) throw error;
      }
    }

    const counts = {
      removedAppointments,
      keptAppointments: total - removedAppointments,
      removedPatients,
      keptPatients: allNew - removedPatients,
    };
    await tx
      .update(agendaImports)
      .set({ undoneAt: now })
      .where(
        and(
          eq(agendaImports.id, importId),
          eq(agendaImports.clinicId, clinicId),
        ),
      );
    await tx.insert(auditLogs).values({
      clinicId,
      actorType: "admin",
      actorUserId,
      action: "agenda.import_undone",
      entityType: "agenda_import",
      entityId: importId,
      changes: counts,
    });
    return { ok: true, ...counts };
  });
}

// The newest import of the clinic that can still be undone, for the panel.
export async function latestUndoableImport(
  clinicId: string,
  now: Date = new Date(),
): Promise<{ id: string; undoUntil: Date; imported: number } | null> {
  return inClinic(clinicId, async (tx) => {
    const [row] = await tx
      .select({
        id: agendaImports.id,
        undoUntil: agendaImports.undoUntil,
        imported: agendaImports.importedCount,
      })
      .from(agendaImports)
      .where(
        and(
          eq(agendaImports.clinicId, clinicId),
          isNull(agendaImports.undoneAt),
          sql`${agendaImports.undoUntil} >= ${now.toISOString()}::timestamptz`,
        ),
      )
      .orderBy(desc(agendaImports.createdAt))
      .limit(1);
    return row ?? null;
  });
}
