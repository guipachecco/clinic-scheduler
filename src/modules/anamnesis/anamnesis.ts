import "server-only";

import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";

import { inClinic, type Tx } from "@/db/client";
import { anamneses, auditLogs, clinics, patients } from "@/db/schema";
import { todayInClinic } from "@/modules/patients/fields";

import { alertsOf } from "./alerts";
import {
  ANSWERS_MAX_BYTES,
  answersSchema,
  copyAnswers,
  type Answers,
} from "./fields";
import {
  availableTemplates,
  isClinicalTemplate,
  type AnamnesisTemplate,
} from "./template";

// Data functions for the anamnesis of a patient. Every function takes the
// clinicId from the session. Everything answers null / not_found / { ok: false }
// when the template is not available to the clinic, the id is not a UUID, the row is
// missing or the patient was anonymized. The answers are health data: they are
// never logged, put in audit_logs.changes or in an error message.

export type AnamnesisStatus =
  "in_progress" | "awaiting_patient" | "to_review" | "completed";

// Who acts in the panel. Root only reads the clinical templates.
export type Actor = { userId: string; isRoot: boolean };

export type AnamnesisListItem = {
  id: string;
  templateTitle: string;
  takenOn: string;
  status: AnamnesisStatus;
  submittedAt: Date | null;
  updatedAt: Date;
};

export type AnamnesisRecord = AnamnesisListItem & {
  patientId: string;
  template: AnamnesisTemplate;
  answers: Answers;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const AUDIT_THROTTLE_MINUTES = 30;

// The templates the clinic may use, when the patient exists there, not
// anonymized; null otherwise. Read inside the caller's transaction.
export async function templatesInScope(
  tx: Tx,
  clinicId: string,
  patientId: string,
  // Writes lock the patient row (share) so they wait behind a concurrent
  // anonymization and then see it committed.
  lock = false,
): Promise<ReadonlyMap<string, AnamnesisTemplate> | null> {
  if (!UUID_PATTERN.test(patientId)) return null;
  const [clinic] = await tx
    .select({
      anamnesisTemplate: clinics.anamnesisTemplate,
      modules: clinics.modules,
    })
    .from(clinics)
    .where(eq(clinics.id, clinicId))
    .limit(1);
  const templates = clinic ? availableTemplates(clinic) : [];
  if (templates.length === 0) return null;
  const query = tx
    .select({ anonymizedAt: patients.anonymizedAt })
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)))
    .limit(1);
  const [patient] = await (lock ? query.for("share") : query);
  if (!patient || patient.anonymizedAt !== null) return null;
  return new Map(templates.map((template) => [template.id, template]));
}

const mayWrite = (template: string, actor: Actor) =>
  !(actor.isRoot && isClinicalTemplate(template));

const isLocked = (row: { template: string; status: AnamnesisStatus }) =>
  row.status === "completed" && isClinicalTemplate(row.template);

const rowOf = (clinicId: string, patientId: string, id: string) =>
  and(
    eq(anamneses.id, id),
    eq(anamneses.clinicId, clinicId),
    eq(anamneses.patientId, patientId),
  );

// A new write time, always later than the stored one so the version check
// tells two quick saves apart (JS dates have millisecond precision).
export function nextUpdatedAt(previous: Date): Date {
  const now = Date.now();
  return new Date(Math.max(now, previous.getTime() + 1));
}

export function audit(
  tx: Tx,
  clinicId: string,
  actor: Actor,
  action: string,
  id: string,
  patientId: string,
) {
  return tx.insert(auditLogs).values({
    clinicId,
    actorType: "admin",
    actorUserId: actor.userId,
    action,
    entityType: "anamnesis",
    entityId: id,
    changes: { patientId, ...(actor.isRoot ? { root: true } : {}) },
  });
}

export async function auditedRecently(
  tx: Tx,
  clinicId: string,
  action: string,
  id: string,
  // Only this account's entries; anyone's without it.
  actorUserId?: string,
): Promise<boolean> {
  const [recent] = await tx
    .select({ id: auditLogs.id })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.clinicId, clinicId),
        eq(auditLogs.action, action),
        eq(auditLogs.entityId, id),
        actorUserId ? eq(auditLogs.actorUserId, actorUserId) : undefined,
        gt(
          auditLogs.createdAt,
          sql`now() - interval '${sql.raw(String(AUDIT_THROTTLE_MINUTES))} minutes'`,
        ),
      ),
    )
    .limit(1);
  return !!recent;
}

export async function listAnamneses(
  clinicId: string,
  patientId: string,
): Promise<AnamnesisListItem[] | null> {
  return inClinic(clinicId, async (tx) => {
    const templates = await templatesInScope(tx, clinicId, patientId);
    if (!templates) return null;
    const rows = await tx
      .select({
        id: anamneses.id,
        template: anamneses.template,
        takenOn: anamneses.takenOn,
        status: anamneses.status,
        submittedAt: anamneses.submittedAt,
        updatedAt: anamneses.updatedAt,
      })
      .from(anamneses)
      .where(
        and(
          eq(anamneses.clinicId, clinicId),
          eq(anamneses.patientId, patientId),
          inArray(anamneses.template, [...templates.keys()]),
        ),
      )
      .orderBy(desc(anamneses.takenOn), desc(anamneses.updatedAt));
    return rows.map(({ template, ...row }) => ({
      ...row,
      templateTitle: templates.get(template)!.title,
    }));
  });
}

export async function getAnamnesis(
  clinicId: string,
  patientId: string,
  id: string,
): Promise<AnamnesisRecord | null> {
  if (!UUID_PATTERN.test(id)) return null;
  return inClinic(clinicId, async (tx) => {
    const templates = await templatesInScope(tx, clinicId, patientId);
    if (!templates) return null;
    const [row] = await tx
      .select()
      .from(anamneses)
      .where(rowOf(clinicId, patientId, id))
      .limit(1);
    const template = row && templates.get(row.template);
    if (!template) return null;
    return {
      id: row.id,
      patientId: row.patientId,
      templateTitle: template.title,
      takenOn: row.takenOn,
      status: row.status,
      submittedAt: row.submittedAt,
      updatedAt: row.updatedAt,
      template,
      answers: row.answers,
    };
  });
}

// A new anamnesis for `today`, starting from the patient's latest one of the
// same template (by date, then by last edit, any status).
export async function createAnamnesis(
  clinicId: string,
  patientId: string,
  templateId: string,
  actor: Actor,
  today: string,
): Promise<{ ok: true; id: string } | { ok: false }> {
  if (!mayWrite(templateId, actor)) return { ok: false };
  return inClinic(clinicId, async (tx) => {
    const templates = await templatesInScope(tx, clinicId, patientId, true);
    const target = templates?.get(templateId);
    if (!target) return { ok: false } as const;
    const [latest] = await tx
      .select({ answers: anamneses.answers })
      .from(anamneses)
      .where(
        and(
          eq(anamneses.clinicId, clinicId),
          eq(anamneses.patientId, patientId),
          eq(anamneses.template, target.id),
        ),
      )
      .orderBy(desc(anamneses.takenOn), desc(anamneses.updatedAt))
      .limit(1);
    const answers = latest
      ? keepValid(copyAnswers(latest.answers, target, target), target)
      : {};
    const [row] = await tx
      .insert(anamneses)
      .values({
        clinicId,
        patientId,
        template: target.id,
        takenOn: today,
        answers,
        createdByUserId: actor.userId,
        updatedByUserId: actor.userId,
        updatedAt: new Date(),
      })
      .returning({ id: anamneses.id });
    await audit(tx, clinicId, actor, "anamnesis.created", row!.id, patientId);
    return { ok: true, id: row!.id } as const;
  });
}

type SaveResult =
  | { ok: true; updatedAt: string }
  | {
      ok: false;
      reason: "not_found" | "conflict" | "invalid";
      fieldErrors?: Record<string, string>;
    };

// Drops any copied answer the current template would reject, so the stored
// copy always passes its schema.
function keepValid(answers: Answers, template: AnamnesisTemplate): Answers {
  const schema = answersSchema(template);
  const out: Answers = {};
  for (const [id, value] of Object.entries(answers)) {
    const parsed = schema.safeParse({ [id]: value });
    if (parsed.success) Object.assign(out, parsed.data);
  }
  return out;
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// Saves the answers and the date of an anamnesis. `expectedUpdatedAt` is the
// version the person opened: when someone saved in between, nothing is written
// (conflict). `today` is the day in the clinic's time zone.
export async function saveAnamnesis(
  clinicId: string,
  patientId: string,
  id: string,
  input: { answers: unknown; takenOn: string; expectedUpdatedAt: string },
  actor: Actor,
  today: string = todayInClinic(),
): Promise<SaveResult> {
  if (!UUID_PATTERN.test(id)) return { ok: false, reason: "not_found" };
  return inClinic(clinicId, async (tx): Promise<SaveResult> => {
    const templates = await templatesInScope(tx, clinicId, patientId, true);
    if (!templates) return { ok: false, reason: "not_found" };
    const [row] = await tx
      .select()
      .from(anamneses)
      .where(rowOf(clinicId, patientId, id))
      .for("update");
    const template = row && templates.get(row.template);
    if (
      !template ||
      !mayWrite(row.template, actor) ||
      isLocked(row) ||
      row.status === "awaiting_patient"
    ) {
      return { ok: false, reason: "not_found" };
    }
    if (row.updatedAt.toISOString() !== input.expectedUpdatedAt) {
      return { ok: false, reason: "conflict" };
    }

    const parsed = answersSchema(template).safeParse(input.answers);
    if (!parsed.success) {
      return {
        ok: false,
        reason: "invalid",
        fieldErrors: { answers: "Há respostas inválidas." },
      };
    }
    if (
      Buffer.byteLength(JSON.stringify(parsed.data), "utf8") > ANSWERS_MAX_BYTES
    ) {
      return {
        ok: false,
        reason: "invalid",
        fieldErrors: { answers: "A ficha ficou grande demais." },
      };
    }
    if (!isRealDate(input.takenOn)) {
      return {
        ok: false,
        reason: "invalid",
        fieldErrors: { takenOn: "Informe uma data válida." },
      };
    }
    if (input.takenOn > today) {
      return {
        ok: false,
        reason: "invalid",
        fieldErrors: { takenOn: "A data não pode ser no futuro." },
      };
    }

    const updatedAt = nextUpdatedAt(row.updatedAt);
    await tx
      .update(anamneses)
      .set({
        answers: parsed.data,
        takenOn: input.takenOn,
        updatedByUserId: actor.userId,
        updatedAt,
      })
      .where(rowOf(clinicId, patientId, id));

    // Autosave would flood the history: one entry per half hour is enough.
    if (!(await auditedRecently(tx, clinicId, "anamnesis.updated", id))) {
      await audit(tx, clinicId, actor, "anamnesis.updated", id, patientId);
    }
    return { ok: true, updatedAt: updatedAt.toISOString() };
  });
}

// Marks an anamnesis completed or in progress. Like saveAnamnesis, it takes
// the version the person holds: when someone saved in between, nothing is
// written (conflict), so the next autosave cannot overwrite their answers.
export async function setAnamnesisStatus(
  clinicId: string,
  patientId: string,
  id: string,
  status: "in_progress" | "completed",
  expectedUpdatedAt: string,
  actor: Actor,
): Promise<
  { ok: true; updatedAt: string } | { ok: false; reason?: "conflict" }
> {
  if (!UUID_PATTERN.test(id)) return { ok: false };
  return inClinic(clinicId, async (tx) => {
    const templates = await templatesInScope(tx, clinicId, patientId, true);
    if (!templates) return { ok: false } as const;
    const [row] = await tx
      .select({
        template: anamneses.template,
        status: anamneses.status,
        updatedAt: anamneses.updatedAt,
      })
      .from(anamneses)
      .where(rowOf(clinicId, patientId, id))
      .for("update");
    if (
      !row ||
      !templates.has(row.template) ||
      !mayWrite(row.template, actor) ||
      row.status === "awaiting_patient" ||
      // A clinical one only moves forward.
      (status === "in_progress" &&
        row.status !== "in_progress" &&
        isClinicalTemplate(row.template))
    ) {
      return { ok: false } as const;
    }
    if (row.updatedAt.toISOString() !== expectedUpdatedAt) {
      return { ok: false, reason: "conflict" } as const;
    }
    if (row.status === status) {
      return { ok: true, updatedAt: row.updatedAt.toISOString() } as const;
    }
    const updatedAt = nextUpdatedAt(row.updatedAt);
    await tx
      .update(anamneses)
      .set({ status, updatedByUserId: actor.userId, updatedAt })
      .where(rowOf(clinicId, patientId, id));
    await audit(
      tx,
      clinicId,
      actor,
      status === "completed" ? "anamnesis.completed" : "anamnesis.reopened",
      id,
      patientId,
    );
    return { ok: true, updatedAt: updatedAt.toISOString() } as const;
  });
}

export async function deleteAnamnesis(
  clinicId: string,
  patientId: string,
  id: string,
  actor: Actor,
): Promise<{ ok: boolean }> {
  if (!UUID_PATTERN.test(id)) return { ok: false };
  return inClinic(clinicId, async (tx) => {
    const templates = await templatesInScope(tx, clinicId, patientId, true);
    if (!templates) return { ok: false };
    const [row] = await tx
      .select({ template: anamneses.template, status: anamneses.status })
      .from(anamneses)
      .where(rowOf(clinicId, patientId, id))
      .for("update");
    if (
      !row ||
      !templates.has(row.template) ||
      !mayWrite(row.template, actor) ||
      isLocked(row)
    ) {
      return { ok: false };
    }
    await tx.delete(anamneses).where(rowOf(clinicId, patientId, id));
    await audit(tx, clinicId, actor, "anamnesis.deleted", id, patientId);
    return { ok: true };
  });
}

// The PDF of an anamnesis was generated (a copy of health data left the app).
// Writes nothing when the anamnesis is out of scope.
export async function recordPdfGenerated(
  clinicId: string,
  patientId: string,
  id: string,
  actor: Actor,
): Promise<void> {
  if (!UUID_PATTERN.test(id)) return;
  await inClinic(clinicId, async (tx) => {
    const templates = await templatesInScope(tx, clinicId, patientId, true);
    if (!templates) return;
    const [row] = await tx
      .select({ template: anamneses.template })
      .from(anamneses)
      .where(rowOf(clinicId, patientId, id))
      .limit(1);
    if (!row || !templates.has(row.template)) return;
    await audit(tx, clinicId, actor, "anamnesis.pdf_generated", id, patientId);
  });
}

// A clinical anamnesis was opened: one entry per account every half hour.
export async function recordAnamnesisViewed(
  clinicId: string,
  patientId: string,
  id: string,
  actor: Actor,
): Promise<void> {
  if (!UUID_PATTERN.test(id)) return;
  const action = "anamnesis.viewed";
  await inClinic(clinicId, async (tx) => {
    const templates = await templatesInScope(tx, clinicId, patientId, true);
    if (!templates) return;
    const [row] = await tx
      .select({ template: anamneses.template })
      .from(anamneses)
      .where(rowOf(clinicId, patientId, id))
      .limit(1);
    if (!row || !templates.has(row.template)) return;
    if (!isClinicalTemplate(row.template)) return;
    if (await auditedRecently(tx, clinicId, action, id, actor.userId)) return;
    await audit(tx, clinicId, actor, action, id, patientId);
  });
}

// What the professional must see before the session, from the newest answered
// anamnesis of each template. Root sees it only inside the anamnesis, where
// the opening is recorded.
export async function getPatientAlerts(
  clinicId: string,
  patientId: string,
  actor: Actor,
): Promise<{ text: string; takenOn: string }[]> {
  if (actor.isRoot) return [];
  return inClinic(clinicId, async (tx) => {
    const templates = await templatesInScope(tx, clinicId, patientId);
    if (!templates) return [];
    const rows = await tx
      .select({
        template: anamneses.template,
        takenOn: anamneses.takenOn,
        answers: anamneses.answers,
      })
      .from(anamneses)
      .where(
        and(
          eq(anamneses.clinicId, clinicId),
          eq(anamneses.patientId, patientId),
          inArray(anamneses.template, [...templates.keys()]),
          inArray(anamneses.status, ["to_review", "completed"]),
        ),
      )
      .orderBy(desc(anamneses.takenOn), desc(anamneses.updatedAt));
    const seen = new Set<string>();
    // Newest first, so a repeated text keeps its newest date.
    const alerts = new Map<string, string>();
    for (const row of rows) {
      if (seen.has(row.template)) continue;
      seen.add(row.template);
      for (const text of alertsOf(templates.get(row.template)!, row.answers)) {
        if (!alerts.has(text)) alerts.set(text, row.takenOn);
      }
    }
    return [...alerts].map(([text, takenOn]) => ({ text, takenOn }));
  });
}
