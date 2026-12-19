import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { inClinic, type Tx } from "@/db/client";
import { isAppointmentOverlapError, isUniqueViolation } from "@/db/errors";
import { agendaImports, auditLogs, patients } from "@/db/schema";
import {
  insertImportedAppointment,
  lockAgenda,
  professionalFor,
} from "@/modules/appointments/appointments";
import { normalizeName } from "@/modules/patients/fields";

import { checkRows, type ReviewProblem, type ReviewRow } from "./review";

// Writes the reviewed rows of a calendar import as appointments, in one
// transaction under the agenda lock. Each row goes in its own savepoint, so
// a row that fails (taken meanwhile, imported by another run) comes back in
// `failed` with its new problem and the others stay. audit_logs get ids and
// counts only, never names, phones, titles or links.

export type ImportResult =
  | {
      ok: true;
      importId: string;
      imported: number;
      newPatients: number;
      withoutPhone: number;
      skipped: number;
      failed: ReviewRow[];
    }
  | { ok: false; formError: string };

const DAY = 24 * 60 * 60 * 1000;

class RowFailed extends Error {
  constructor(readonly problem: ReviewProblem) {
    super(problem);
  }
}

// Locks the patient FOR SHARE (as every appointment write does) and gives
// her the calendar's phone when she has none, unless another patient of the
// clinic already has that phone + name. Returns her phone after that.
async function patientPhone(
  tx: Tx,
  clinicId: string,
  patientId: string,
  phone: string | null,
): Promise<string | null> {
  const where = and(
    eq(patients.id, patientId),
    eq(patients.clinicId, clinicId),
  );
  const [patient] = await tx
    .select({ phone: patients.phone, anonymizedAt: patients.anonymizedAt })
    .from(patients)
    .where(where)
    .for("share");
  if (!patient || patient.anonymizedAt) throw new RowFailed("choose_patient");
  if (patient.phone || !phone) return patient.phone;
  try {
    await tx.transaction((sp) =>
      sp
        .update(patients)
        .set({ phone })
        .where(and(where, isNull(patients.phone))),
    );
    return phone;
  } catch (error) {
    if (!isUniqueViolation(error, "patients_phone_name_idx")) throw error;
    return null;
  }
}

export async function importAgenda(
  clinicId: string,
  actorUserId: string,
  input: { rows: ReviewRow[]; professionalId: string; reminders: boolean },
  now: Date = new Date(),
): Promise<ImportResult> {
  return inClinic(clinicId, async (tx): Promise<ImportResult> => {
    await lockAgenda(tx, clinicId);
    const professional = await professionalFor(
      tx,
      clinicId,
      input.professionalId,
    );
    if ("fail" in professional) {
      return {
        ok: false,
        formError: "Escolha uma profissional ativa da equipe.",
      };
    }
    const rows = await checkRows(
      clinicId,
      input.rows,
      { professionalId: professional.id },
      tx,
    );
    const [created] = await tx
      .insert(agendaImports)
      .values({
        clinicId,
        createdByUserId: actorUserId,
        createdAt: now,
        undoUntil: new Date(now.getTime() + DAY),
      })
      .returning({ id: agendaImports.id });
    const importId = created!.id;

    // New patients of this run by normalized name: the same name twice is
    // one patient. Filled only once her row's savepoint has gone through.
    const newByName = new Map<string, string>();
    const withoutPhone = new Set<string>();
    const failed: ReviewRow[] = [];
    let imported = 0;
    let skipped = 0;

    for (const [i, row] of rows.entries()) {
      const sent = input.rows[i]!;
      // Only what the owner left ticked and ready is tried.
      if (!sent.checked || sent.problem !== "none") {
        skipped += 1;
        continue;
      }
      if (!row.checked) {
        failed.push(row);
        continue;
      }
      const name = normalizeName(row.name);
      try {
        const done = await tx.transaction(async (sp) => {
          let patientId = row.patientId ?? newByName.get(name);
          const isNew = !patientId;
          if (!patientId) {
            const [patient] = await sp
              .insert(patients)
              .values({
                clinicId,
                name: row.name.trim(),
                nameNormalized: name,
                importId,
              })
              .returning({ id: patients.id });
            patientId = patient!.id;
          }
          const phone = await patientPhone(sp, clinicId, patientId, row.phone);
          const result = await insertImportedAppointment(
            sp,
            clinicId,
            {
              patientId,
              serviceId: row.serviceId!,
              professionalId: professional.id,
              startsAt: new Date(row.startsAt),
              endsAt: new Date(row.endsAt),
              importId,
              importUid: row.uid,
              whatsappReminder: input.reminders && phone !== null,
            },
            actorUserId,
            now,
          );
          if (!result.ok) {
            throw new RowFailed(
              result.kind === "conflict" ? "conflict" : "missing_service",
            );
          }
          return { patientId, isNew, phone };
        });
        imported += 1;
        if (done.isNew) newByName.set(name, done.patientId);
        if (done.phone) withoutPhone.delete(done.patientId);
        else withoutPhone.add(done.patientId);
      } catch (error) {
        const problem: ReviewProblem | null =
          error instanceof RowFailed
            ? error.problem
            : isUniqueViolation(error, "appointments_import_uid_idx")
              ? "already_imported"
              : isAppointmentOverlapError(error)
                ? "conflict"
                : null;
        if (!problem) throw error;
        failed.push({
          ...row,
          checked: false,
          problem,
          conflictWith: null,
          ...(problem === "choose_patient" ? { patientId: null } : {}),
        });
      }
    }

    const counts = {
      imported,
      newPatients: newByName.size,
      withoutPhone: withoutPhone.size,
      skipped,
    };
    // Everything that did not go in, failed rows included, stayed out.
    await tx
      .update(agendaImports)
      .set({
        importedCount: imported,
        newPatientsCount: counts.newPatients,
        skippedCount: skipped + failed.length,
      })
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
      action: "agenda.imported",
      entityType: "agenda_import",
      entityId: importId,
      changes: {
        ...counts,
        failed: failed.length,
        professionalId: professional.id,
        reminders: input.reminders,
      },
    });
    return { ok: true, importId, ...counts, failed };
  });
}
