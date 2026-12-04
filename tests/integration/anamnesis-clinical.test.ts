import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  anamneses,
  auditLogs,
  clinicalLinks,
  clinics,
  patients,
  users,
} from "@/db/schema";
import {
  createAnamnesis,
  deleteAnamnesis,
  getAnamnesis,
  getPatientAlerts,
  listAnamneses,
  recordAnamnesisViewed,
  recordPdfGenerated,
  saveAnamnesis,
  setAnamnesisStatus,
  type Actor,
} from "@/modules/anamnesis/anamnesis";
import type { Answers } from "@/modules/anamnesis/fields";
import { DEFAULT_CLINIC_MODULES } from "@/modules/clinics/modules";
import { anonymizePatient } from "@/modules/patients/patients";

import { otherClinic } from "../helpers/clinic";
import { unlocked } from "../helpers/unlocked";

// The templates of the clinical module in the panel. Every record is
// fictitious and exists only during the test.

const TODAY = "2026-12-03";
const EMAIL = "dona-prontuario@fichas.example.test";
const FACIAL = "facial-v1";
const INTEGRATIVE = "integrativa-ads-v1";

let clinicId: string;
let patientId: string;
let owner: Actor;
let root: Actor;

type Status = "in_progress" | "awaiting_patient" | "to_review" | "completed";

async function setModules(on: boolean, template: string | null = null) {
  await db
    .update(clinics)
    .set({
      modules: [
        ...DEFAULT_CLINIC_MODULES,
        ...(on ? ["clinical" as const] : []),
      ],
      anamnesisTemplateChoice: template,
    })
    .where(eq(clinics.id, clinicId));
}

async function insert(
  values: {
    status?: Status;
    template?: string;
    answers?: Answers;
    takenOn?: string;
  } = {},
) {
  const [row] = await db
    .insert(anamneses)
    .values({
      clinicId,
      patientId,
      template: FACIAL,
      takenOn: TODAY,
      ...values,
    })
    .returning({ id: anamneses.id });
  return row!.id;
}

const stored = async (id: string) =>
  (await db.select().from(anamneses).where(eq(anamneses.id, id)))[0];

async function save(id: string, answers: Answers, actor = owner) {
  const row = await stored(id);
  return saveAnamnesis(
    clinicId,
    patientId,
    id,
    {
      answers,
      takenOn: TODAY,
      expectedUpdatedAt: row!.updatedAt.toISOString(),
    },
    actor,
    TODAY,
  );
}

async function status(
  id: string,
  next: "in_progress" | "completed",
  actor = owner,
) {
  const row = await stored(id);
  return setAnamnesisStatus(
    clinicId,
    patientId,
    id,
    next,
    row!.updatedAt.toISOString(),
    actor,
  );
}

const audits = (id: string, action: string) =>
  db
    .select({ changes: auditLogs.changes, actor: auditLogs.actorUserId })
    .from(auditLogs)
    .where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, action)));

async function clear() {
  await unlocked((tx) =>
    tx.delete(clinicalLinks).where(eq(clinicalLinks.clinicId, clinicId)),
  );
  await unlocked((tx) =>
    tx.delete(anamneses).where(eq(anamneses.clinicId, clinicId)),
  );
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, clinicId));
  await db.delete(patients).where(eq(patients.clinicId, clinicId));
}

beforeAll(async () => {
  clinicId = await otherClinic("clinica-prontuario-teste");
  await db.delete(users).where(eq(users.email, EMAIL));
  const [user] = await db
    .insert(users)
    .values({ name: "Dona Prontuário", email: EMAIL, role: "admin", clinicId })
    .returning({ id: users.id });
  owner = { userId: user!.id, isRoot: false };
  root = { userId: user!.id, isRoot: true };
});

beforeEach(async () => {
  await clear();
  await setModules(true);
  const [row] = await db
    .insert(patients)
    .values({
      clinicId,
      name: "Paciente Prontuário",
      nameNormalized: "paciente prontuario",
      phone: "+5511900000401",
      birthDate: "1990-05-10",
    })
    .returning({ id: patients.id });
  patientId = row!.id;
});

afterAll(async () => {
  await clear();
  await db.delete(users).where(inArray(users.id, [owner.userId]));
  await endPools();
});

describe("which templates", () => {
  it("a clinic without clinical cannot create a clinical anamnesis", async () => {
    await setModules(false, INTEGRATIVE);
    expect(
      await createAnamnesis(clinicId, patientId, FACIAL, owner, TODAY),
    ).toEqual({ ok: false });
    expect(
      (await createAnamnesis(clinicId, patientId, INTEGRATIVE, owner, TODAY))
        .ok,
    ).toBe(true);
  });

  it("an unknown template is refused", async () => {
    expect(
      await createAnamnesis(clinicId, patientId, "nope", owner, TODAY),
    ).toEqual({ ok: false });
  });

  it("turning clinical off hides only its anamneses; on again shows them", async () => {
    await setModules(true, INTEGRATIVE);
    const facial = await insert();
    const integrative = await insert({ template: INTEGRATIVE });
    const listed = async () =>
      (await listAnamneses(clinicId, patientId))?.map((i) => i.id).sort();
    expect(await listed()).toEqual([facial, integrative].sort());
    await setModules(false, INTEGRATIVE);
    expect(await listed()).toEqual([integrative]);
    expect(await getAnamnesis(clinicId, patientId, facial)).toBeNull();
    await setModules(true, INTEGRATIVE);
    expect(await getAnamnesis(clinicId, patientId, facial)).not.toBeNull();
  });

  it("lists the template's title", async () => {
    await insert();
    expect((await listAnamneses(clinicId, patientId))?.[0]?.templateTitle).toBe(
      "Anamnese facial",
    );
  });

  it("copies only from the same template", async () => {
    await insert({
      answers: { saude_gestante: "nao", facial_queixa: "Manchas" },
      takenOn: "2026-11-01",
    });
    await insert({
      template: "corporal-v1",
      answers: { saude_gestante: "sim" },
      takenOn: "2026-12-01",
    });
    const result = await createAnamnesis(
      clinicId,
      patientId,
      FACIAL,
      owner,
      TODAY,
    );
    if (!result.ok) throw new Error("create failed");
    expect((await stored(result.id))!.answers).toEqual({
      saude_gestante: "nao",
      facial_queixa: "Manchas",
    });
  });
});

describe("statuses", () => {
  it("awaiting_patient refuses save and status", async () => {
    const id = await insert({ status: "awaiting_patient" });
    expect(await save(id, { facial_queixa: "x" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect((await status(id, "completed")).ok).toBe(false);
    expect((await status(id, "in_progress")).ok).toBe(false);
    expect((await stored(id))!.status).toBe("awaiting_patient");
  });

  it("to_review can be edited and completed, never sent back", async () => {
    const id = await insert({ status: "to_review" });
    expect((await status(id, "in_progress")).ok).toBe(false);
    expect((await save(id, { facial_queixa: "x" })).ok).toBe(true);
    expect((await stored(id))!.status).toBe("to_review");
    expect((await status(id, "completed")).ok).toBe(true);
  });

  it("a completed clinical anamnesis refuses save, reopen and delete", async () => {
    const id = await insert({ status: "completed" });
    expect(await save(id, { facial_queixa: "x" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect((await status(id, "in_progress")).ok).toBe(false);
    expect(await deleteAnamnesis(clinicId, patientId, id, owner)).toEqual({
      ok: false,
    });
    expect((await stored(id))!.answers).toEqual({});
  });

  it("a clinical draft can be deleted", async () => {
    const id = await insert();
    expect(await deleteAnamnesis(clinicId, patientId, id, owner)).toEqual({
      ok: true,
    });
  });
});

describe("root", () => {
  it("reads a clinical anamnesis and writes nothing", async () => {
    const id = await insert();
    expect(await getAnamnesis(clinicId, patientId, id)).not.toBeNull();
    expect(
      await createAnamnesis(clinicId, patientId, FACIAL, root, TODAY),
    ).toEqual({ ok: false });
    expect(await save(id, { facial_queixa: "x" }, root)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect((await status(id, "completed", root)).ok).toBe(false);
    expect(await deleteAnamnesis(clinicId, patientId, id, root)).toEqual({
      ok: false,
    });
  });

  it("still edits the integrative one", async () => {
    await setModules(false, INTEGRATIVE);
    const result = await createAnamnesis(
      clinicId,
      patientId,
      INTEGRATIVE,
      root,
      TODAY,
    );
    if (!result.ok) throw new Error("create failed");
    expect((await save(result.id, { queixas_principais: "x" }, root)).ok).toBe(
      true,
    );
  });

  it("each opening is recorded, once in 30 minutes", async () => {
    const id = await insert();
    await recordAnamnesisViewed(clinicId, patientId, id, root);
    await recordAnamnesisViewed(clinicId, patientId, id, root);
    expect(await audits(id, "anamnesis.viewed")).toEqual([
      { changes: { patientId, root: true }, actor: root.userId },
    ]);
    await recordPdfGenerated(clinicId, patientId, id, root);
    expect((await audits(id, "anamnesis.pdf_generated"))[0]!.changes).toEqual({
      patientId,
      root: true,
    });
  });

  it("opening the integrative one is not recorded, as before", async () => {
    await setModules(false, INTEGRATIVE);
    const id = await insert({ template: INTEGRATIVE });
    await recordAnamnesisViewed(clinicId, patientId, id, root);
    expect(await audits(id, "anamnesis.viewed")).toEqual([]);
  });
});

describe("alerts", () => {
  it("come from the newest answered one of each template, without repeats", async () => {
    await insert({
      status: "completed",
      answers: { facial_acidos: "sim" },
      takenOn: "2026-10-01",
    });
    await insert({
      status: "completed",
      answers: { saude_gestante: "sim" },
      takenOn: "2026-11-01",
    });
    await insert({
      template: "corporal-v1",
      status: "to_review",
      answers: { saude_gestante: "sim", corporal_varizes: "sim" },
      takenOn: "2026-12-01",
    });
    await insert({
      answers: { saude_alergia: "sim" },
      status: "in_progress",
      takenOn: "2026-12-02",
    });
    expect(await getPatientAlerts(clinicId, patientId, owner)).toEqual([
      { text: "Está grávida ou amamentando?: Sim", takenOn: "2026-12-01" },
      { text: "Tem varizes ou má circulação?: Sim", takenOn: "2026-12-01" },
    ]);
  });

  it("root gets none on the record", async () => {
    await insert({ status: "completed", answers: { saude_gestante: "sim" } });
    expect(await getPatientAlerts(clinicId, patientId, root)).toEqual([]);
  });

  it("a clinic with the module off gets none", async () => {
    await insert({ status: "completed", answers: { saude_gestante: "sim" } });
    await setModules(false);
    expect(await getPatientAlerts(clinicId, patientId, owner)).toEqual([]);
  });
});

describe("anonymizing", () => {
  it("is refused with a completed clinical anamnesis and changes nothing", async () => {
    await insert({ status: "completed" });
    await insert();
    await setModules(false);
    expect(await anonymizePatient(clinicId, patientId, owner.userId)).toEqual({
      ok: false,
      reason: "has_clinical_record",
    });
    const [row] = await db
      .select()
      .from(patients)
      .where(eq(patients.id, patientId));
    expect(row!.anonymizedAt).toBeNull();
    expect(row!.phone).not.toBeNull();
    expect(
      await db
        .select()
        .from(anamneses)
        .where(eq(anamneses.patientId, patientId)),
    ).toHaveLength(2);
  });

  it("still deletes drafts, their links and integrative ones", async () => {
    const draft = await insert({ status: "awaiting_patient" });
    await insert({ template: INTEGRATIVE, status: "completed" });
    await db.insert(clinicalLinks).values({
      clinicId,
      anamnesisId: draft,
      codeHash: "hash-anonimizar",
      expiresAt: new Date(Date.now() + 1000),
    });
    expect(await anonymizePatient(clinicId, patientId, owner.userId)).toEqual({
      ok: true,
    });
    expect(
      await db.select().from(anamneses).where(eq(anamneses.clinicId, clinicId)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(clinicalLinks)
        .where(eq(clinicalLinks.clinicId, clinicId)),
    ).toEqual([]);
  });
});
