import "server-only";

import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  notInArray,
  sql,
} from "drizzle-orm";

import { inClinic } from "@/db/client";
import {
  agendaImports,
  appointments,
  asaasDeposits,
  auditLogs,
  clinicalNotes,
  installments,
  patients,
  receipts,
  returnContacts,
  saleSessions,
} from "@/db/schema";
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
      // One reason each, first match wins: past (already happened), changed
      // (status, audit entry, or the owner reached her patient), paid, sold,
      // clinicalRecord, other (any remaining foreign key).
      keptAppointments: {
        past: number;
        changed: number;
        paid: number;
        sold: number;
        clinicalRecord: number;
        other: number;
      };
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

    const all = await tx
      .select({
        id: appointments.id,
        patientId: appointments.patientId,
        startsAt: appointments.startsAt,
        status: appointments.status,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          eq(appointments.importId, importId),
        ),
      );
    const ids = all.map((a) => a.id);
    const newPatients = await tx
      .select({
        id: patients.id,
        userId: patients.userId,
        createdAt: patients.createdAt,
      })
      .from(patients)
      .where(
        and(eq(patients.clinicId, clinicId), eq(patients.importId, importId)),
      );
    const newIds = newPatients.map((p) => p.id);

    const has = async (
      rows: Promise<{ id: string | null }[]>,
    ): Promise<Set<string>> =>
      new Set((await rows).map((r) => r.id).filter((v): v is string => !!v));
    const audited = await has(
      tx
        .selectDistinct({ id: auditLogs.entityId })
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.clinicId, clinicId),
            eq(auditLogs.entityType, "appointment"),
            inArray(auditLogs.entityId, ids),
            notInArray(auditLogs.action, [
              "appointment.imported",
              "appointment.reminder_sent",
            ]),
          ),
        ),
    );
    const paid = new Set<string>();
    for (const rows of [
      tx
        .select({ id: receipts.appointmentId })
        .from(receipts)
        .where(inArray(receipts.appointmentId, ids)),
      tx
        .select({ id: installments.appointmentId })
        .from(installments)
        .where(inArray(installments.appointmentId, ids)),
      tx
        .select({ id: asaasDeposits.appointmentId })
        .from(asaasDeposits)
        .where(inArray(asaasDeposits.appointmentId, ids)),
    ]) {
      for (const v of await has(rows)) paid.add(v);
    }
    const sold = await has(
      tx
        .select({ id: saleSessions.appointmentId })
        .from(saleSessions)
        .where(inArray(saleSessions.appointmentId, ids)),
    );
    const clinical = await has(
      tx
        .select({ id: clinicalNotes.appointmentId })
        .from(clinicalNotes)
        .where(inArray(clinicalNotes.appointmentId, ids)),
    );
    // A new patient the owner reached (return contact, or any audit entry on
    // her after the import made her) stays, and so do her appointments.
    const withReturn = await has(
      tx
        .select({ id: returnContacts.patientId })
        .from(returnContacts)
        .where(inArray(returnContacts.patientId, newIds)),
    );
    const edited = new Set<string>();
    const patientAudit = await tx
      .select({ id: auditLogs.entityId, at: auditLogs.createdAt })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.clinicId, clinicId),
          eq(auditLogs.entityType, "patient"),
          inArray(auditLogs.entityId, newIds),
        ),
      );
    for (const log of patientAudit) {
      const made = newPatients.find((p) => p.id === log.id)!.createdAt;
      if (log.at > made) edited.add(log.id!);
    }
    const reached = new Set([...withReturn, ...edited]);

    // One reason per appointment, first match wins, in this order.
    const kept = {
      past: 0,
      changed: 0,
      paid: 0,
      sold: 0,
      clinicalRecord: 0,
      other: 0,
    };
    let removedAppointments = 0;
    for (const a of all) {
      const reason =
        a.startsAt <= now
          ? "past"
          : a.status !== "confirmed" ||
              audited.has(a.id) ||
              reached.has(a.patientId)
            ? "changed"
            : paid.has(a.id)
              ? "paid"
              : sold.has(a.id)
                ? "sold"
                : clinical.has(a.id)
                  ? "clinicalRecord"
                  : null;
      if (reason) {
        kept[reason] += 1;
        continue;
      }
      try {
        await tx.transaction((sp) =>
          sp
            .delete(appointments)
            .where(
              and(
                eq(appointments.id, a.id),
                eq(appointments.clinicId, clinicId),
              ),
            ),
        );
        removedAppointments += 1;
      } catch (error) {
        // Something else points at it (stock movement, ...): it stays.
        if (!isForeignKeyViolation(error)) throw error;
        kept.other += 1;
      }
    }

    let removedPatients = 0;
    for (const p of newPatients) {
      if (p.userId || reached.has(p.id)) continue;
      try {
        await tx.transaction((sp) =>
          sp
            .delete(patients)
            .where(and(eq(patients.id, p.id), eq(patients.clinicId, clinicId))),
        );
        removedPatients += 1;
      } catch (error) {
        if (!isForeignKeyViolation(error)) throw error;
      }
    }

    const counts = {
      removedAppointments,
      keptAppointments: kept,
      removedPatients,
      keptPatients: newPatients.length - removedPatients,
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
          gt(agendaImports.importedCount, 0),
          sql`${agendaImports.undoUntil} >= ${now.toISOString()}::timestamptz`,
        ),
      )
      .orderBy(desc(agendaImports.createdAt))
      .limit(1);
    return row ?? null;
  });
}
