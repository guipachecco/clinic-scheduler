import { createHash } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  anamneses,
  auditLogs,
  clinicalLinks,
  clinics,
  patients,
  rateLimits,
  users,
} from "@/db/schema";
import { getPatientAlerts, type Actor } from "@/modules/anamnesis/anamnesis";
import { todayInClinic } from "@/modules/patients/fields";
import {
  cancelAnamnesisLink,
  createAnamnesisLink,
  getLinkState,
  renewAnamnesisLink,
} from "@/modules/anamnesis/links";
import {
  readLink,
  saveLink,
  verifyLink,
} from "@/modules/anamnesis/public-link";
import { DEFAULT_CLINIC_MODULES } from "@/modules/clinics/modules";
import { confirmLink } from "@/modules/patients/links";
import { anonymizePatient, updatePatient } from "@/modules/patients/patients";

import { otherClinic } from "../helpers/clinic";
import { unlocked } from "../helpers/unlocked";

// The secret link a patient answers an anamnesis by, from both sides. Every
// record is fictitious and exists only during the test.

const TODAY = "2026-12-03";
const EMAIL = "dona-links@fichas.example.test";
const SLUG = "clinica-links-teste";
const BIRTH = "1990-05-10";
const FACIAL = "facial-v1";
const GONE = { ok: false, reason: "gone" };

let clinicId: string;
let patientId: string;
let owner: Actor;
let ipCounter = 0;

const ip = () => `10.9.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

async function newPatient(values: Partial<typeof patients.$inferInsert> = {}) {
  const [row] = await db
    .insert(patients)
    .values({
      clinicId,
      name: "Paciente Link",
      nameNormalized: "paciente link",
      phone: "+5511900000501",
      birthDate: BIRTH,
      ...values,
    })
    .returning({ id: patients.id });
  return row!.id;
}

async function send() {
  const result = await createAnamnesisLink(
    clinicId,
    patientId,
    FACIAL,
    owner,
    TODAY,
  );
  if (!result.ok) throw new Error(`link refused: ${result.reason}`);
  return result;
}

async function renew(anamnesisId: string) {
  const result = await renewAnamnesisLink(
    clinicId,
    patientId,
    anamnesisId,
    owner,
  );
  if (!result.ok) throw new Error(`renew refused: ${result.reason}`);
  return result.code;
}

async function open(code: string) {
  const result = await verifyLink(SLUG, code, BIRTH, ip());
  if (!result.ok) throw new Error(`verify refused: ${result.reason}`);
  return result.session;
}

const anamnesis = async (id: string) =>
  (await db.select().from(anamneses).where(eq(anamneses.id, id)))[0]!;

const links = (id: string) =>
  db.select().from(clinicalLinks).where(eq(clinicalLinks.anamnesisId, id));

const setPatient = (values: object) =>
  db.update(patients).set(values).where(eq(patients.id, patientId));

async function clear() {
  await unlocked(async (tx) => {
    await tx.delete(clinicalLinks).where(eq(clinicalLinks.clinicId, clinicId));
    await tx.delete(anamneses).where(eq(anamneses.clinicId, clinicId));
  });
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, clinicId));
  await db.delete(patients).where(eq(patients.clinicId, clinicId));
}

beforeAll(async () => {
  clinicId = await otherClinic(SLUG);
  await otherClinic("outra-clinica-teste");
  await db.delete(users).where(eq(users.email, EMAIL));
  const [user] = await db
    .insert(users)
    .values({ name: "Dona Links", email: EMAIL, role: "admin", clinicId })
    .returning({ id: users.id });
  owner = { userId: user!.id, isRoot: false };
});

beforeEach(async () => {
  await clear();
  await db
    .update(clinics)
    .set({
      modules: [...DEFAULT_CLINIC_MODULES, "clinical"],
      isActive: true,
      anamnesisTemplateChoice: null,
    })
    .where(eq(clinics.id, clinicId));
  patientId = await newPatient();
});

afterAll(async () => {
  await clear();
  await db.delete(users).where(eq(users.id, owner.userId));
  await endPools();
});

describe("the clinic's side", () => {
  it("creates a blank anamnesis and stores only the hash of the code", async () => {
    await db.insert(anamneses).values({
      clinicId,
      patientId,
      template: FACIAL,
      takenOn: "2026-11-01",
      answers: { facial_queixa: "segredo antigo" },
    });
    const { anamnesisId, code } = await send();
    const row = await anamnesis(anamnesisId);
    expect(row.status).toBe("awaiting_patient");
    expect(row.answers).toEqual({});
    const [link] = await links(anamnesisId);
    expect(link!.codeHash).toBe(hash(code));
    expect(JSON.stringify(link)).not.toContain(code);
    const days =
      (link!.expiresAt.getTime() - link!.createdAt.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(7, 2);
    expect(await getLinkState(clinicId, anamnesisId)).toBe("active");
  });

  it("refuses what cannot be answered by link", async () => {
    const create = (actor = owner, template = FACIAL) =>
      createAnamnesisLink(clinicId, patientId, template, actor, TODAY);

    await setPatient({ birthDate: null });
    expect(await create()).toEqual({ ok: false, reason: "no_birth_date" });
    await setPatient({ birthDate: BIRTH });
    const match = await newPatient({ name: "Match", nameNormalized: "match" });
    await setPatient({ pendingLinkPatientId: match });
    expect(await create()).toEqual({ ok: false, reason: "pending_link" });
    await setPatient({ pendingLinkPatientId: null });

    const notFound = { ok: false, reason: "not_found" };
    expect(await create({ ...owner, isRoot: true })).toEqual(notFound);
    await db
      .update(clinics)
      .set({ anamnesisTemplateChoice: "integrativa-ads-v1" })
      .where(eq(clinics.id, clinicId));
    expect(await create(owner, "integrativa-ads-v1")).toEqual(notFound);
    await db
      .update(clinics)
      .set({ modules: [...DEFAULT_CLINIC_MODULES] })
      .where(eq(clinics.id, clinicId));
    expect(await create()).toEqual(notFound);
    expect(
      await db.select().from(anamneses).where(eq(anamneses.clinicId, clinicId)),
    ).toEqual([]);
  });

  it("renewing cancels the old link and keeps what she wrote", async () => {
    const { anamnesisId, code } = await send();
    const session = await open(code);
    await saveLink(SLUG, session, { facial_queixa: "Manchas" }, false);
    const newCode = await renew(anamnesisId);
    expect(await verifyLink(SLUG, code, BIRTH, ip())).toEqual(GONE);
    expect(await readLink(SLUG, session)).toBeNull();
    expect((await readLink(SLUG, await open(newCode)))!.answers).toEqual({
      facial_queixa: "Manchas",
    });
  });

  it("cancelling gives the anamnesis back to the clinic", async () => {
    const { anamnesisId, code } = await send();
    const cancel = (actor: Actor) =>
      cancelAnamnesisLink(clinicId, patientId, anamnesisId, actor);
    expect(await cancel({ ...owner, isRoot: true })).toEqual({ ok: false });
    expect(await cancel(owner)).toEqual({ ok: true });
    expect((await anamnesis(anamnesisId)).status).toBe("in_progress");
    expect(await getLinkState(clinicId, anamnesisId)).toBe("cancelled");
    expect(await verifyLink(SLUG, code, BIRTH, ip())).toEqual(GONE);
  });

  it("another clinic neither renews, cancels nor sees it", async () => {
    const { anamnesisId } = await send();
    const other = await otherClinic("outra-clinica-teste");
    expect(
      (await renewAnamnesisLink(other, patientId, anamnesisId, owner)).ok,
    ).toBe(false);
    expect(
      await cancelAnamnesisLink(other, patientId, anamnesisId, owner),
    ).toEqual({ ok: false });
    expect(await getLinkState(other, anamnesisId)).toBe("none");
  });

  it("a new phone cancels the active link; a new name does not", async () => {
    const { anamnesisId } = await send();
    const values = {
      name: "Paciente Link Novo",
      nickname: null,
      cpf: null,
      rg: null,
      phone: "+5511900000501",
      landlinePhone: null,
      email: null,
      birthDate: BIRTH,
      gender: null,
      referralSource: null,
      referredBy: null,
      notes: null,
      noReturnContact: false,
    };
    const update = (phone: string) =>
      updatePatient(clinicId, patientId, { ...values, phone }, owner.userId);
    expect((await update("+5511900000501")).ok).toBe(true);
    expect(await getLinkState(clinicId, anamnesisId)).toBe("active");
    expect((await update("+5511900000502")).ok).toBe(true);
    expect(await getLinkState(clinicId, anamnesisId)).toBe("cancelled");
  });

  it("É a mesma moves the anamnesis and cancels its link", async () => {
    const { anamnesisId } = await send();
    const existing = await newPatient({
      name: "Ficha Antiga",
      nameNormalized: "ficha antiga",
    });
    await setPatient({ pendingLinkPatientId: existing });
    expect(await confirmLink(clinicId, patientId, owner.userId)).toEqual({
      ok: true,
    });
    expect((await anamnesis(anamnesisId)).patientId).toBe(existing);
    expect(await getLinkState(clinicId, anamnesisId)).toBe("cancelled");
  });
});

describe("the patient's side", () => {
  it("opens, saves a part and submits", async () => {
    const { anamnesisId, code } = await send();
    const session = await open(code);
    const blank = await readLink(SLUG, session);
    expect(blank!.template.id).toBe(FACIAL);
    expect(blank!.answers).toEqual({});
    expect(
      await saveLink(SLUG, session, { saude_gestante: "nao" }, false),
    ).toBe("saved");
    expect((await anamnesis(anamnesisId)).status).toBe("awaiting_patient");
    const answers = { saude_gestante: "sim", facial_queixa: "Manchas" };
    expect(await saveLink(SLUG, session, answers, true)).toBe("submitted");
    const row = await anamnesis(anamnesisId);
    expect(row).toMatchObject({
      status: "to_review",
      answers,
      patientAnswers: answers,
    });
    expect(row.submittedAt).toBeInstanceOf(Date);
    expect(await readLink(SLUG, session)).toBeNull();
    expect(await saveLink(SLUG, session, {}, false)).toBe("gone");
    const audits = JSON.stringify(
      await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.entityId, anamnesisId)),
    );
    expect(audits).toContain("anamnesis.submitted");
    expect(audits).not.toContain("Manchas");
    expect(audits).not.toContain(code);
  });

  it("carries the day she answered, so her alert is the newest", async () => {
    const result = await createAnamnesisLink(
      clinicId,
      patientId,
      FACIAL,
      owner,
      "2020-01-01",
    );
    if (!result.ok) throw new Error(result.reason);
    await db.insert(anamneses).values({
      clinicId,
      patientId,
      template: FACIAL,
      takenOn: "2020-01-03",
      status: "to_review",
      answers: { saude_gestante: "nao" },
    });
    const session = await open(result.code);
    const save = (submit: boolean) =>
      saveLink(SLUG, session, { saude_gestante: "sim" }, submit);
    await save(false);
    expect((await anamnesis(result.anamnesisId)).takenOn).toBe("2020-01-01");
    await save(true);
    const today = todayInClinic();
    expect((await anamnesis(result.anamnesisId)).takenOn).toBe(today);
    expect(await getPatientAlerts(clinicId, patientId, owner)).toEqual([
      { text: "Está grávida ou amamentando?: Sim", takenOn: today },
    ]);
  });

  it("five wrong birth dates lock it, and fixing the record does not unlock it", async () => {
    const { anamnesisId, code } = await send();
    for (let i = 0; i < 5; i++) {
      expect(await verifyLink(SLUG, code, "1991-01-01", ip())).toEqual({
        ok: false,
        reason: "wrong",
      });
    }
    expect(await verifyLink(SLUG, code, BIRTH, ip())).toEqual(GONE);
    expect(await getLinkState(clinicId, anamnesisId)).toBe("locked");
    await setPatient({ birthDate: "1991-01-01" });
    expect(await verifyLink(SLUG, code, "1991-01-01", ip())).toEqual(GONE);
    const newCode = await renew(anamnesisId);
    expect((await verifyLink(SLUG, newCode, "1991-01-01", ip())).ok).toBe(true);
  });

  it("a date that does not exist costs no attempt", async () => {
    const { anamnesisId, code } = await send();
    expect(await verifyLink(SLUG, code, "2026-02-30", ip())).toEqual({
      ok: false,
      reason: "wrong",
    });
    expect((await links(anamnesisId))[0]!.attempts).toBe(0);
  });

  it("expired, unknown, malformed and another clinic's links are gone", async () => {
    const { anamnesisId, code } = await send();
    const verify = (slug: string, value: string) =>
      verifyLink(slug, value, BIRTH, ip());
    expect(await verify("outra-clinica-teste", code)).toEqual(GONE);
    expect(await verify(SLUG, "a".repeat(43))).toEqual(GONE);
    expect(await verify(SLUG, "curto")).toEqual(GONE);
    await db
      .update(clinicalLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(clinicalLinks.anamnesisId, anamnesisId));
    expect(await verify(SLUG, code)).toEqual(GONE);
    expect(await getLinkState(clinicId, anamnesisId)).toBe("expired");
  });

  it("a second phone ends the first session", async () => {
    const { anamnesisId, code } = await send();
    const first = await open(code);
    const second = await open(code);
    expect(await saveLink(SLUG, first, { facial_queixa: "velho" }, true)).toBe(
      "gone",
    );
    expect((await anamnesis(anamnesisId)).answers).toEqual({});
    expect(await readLink(SLUG, second)).not.toBeNull();
  });

  it("a session older than two hours is gone", async () => {
    const { anamnesisId, code } = await send();
    const session = await open(code);
    await db
      .update(clinicalLinks)
      .set({ verifiedAt: new Date(Date.now() - 2 * 3_600_000 - 1000) })
      .where(eq(clinicalLinks.anamnesisId, anamnesisId));
    expect(await readLink(SLUG, session)).toBeNull();
    expect(await saveLink(SLUG, session, { facial_queixa: "x" }, true)).toBe(
      "gone",
    );
  });

  it("two submits at once are one submission, and both succeed", async () => {
    const { anamnesisId, code } = await send();
    const session = await open(code);
    const submit = () => saveLink(SLUG, session, { facial_queixa: "Um" }, true);
    expect(await Promise.all([submit(), submit()])).toEqual([
      "submitted",
      "submitted",
    ]);
    const audits = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, anamnesisId),
          eq(auditLogs.action, "anamnesis.submitted"),
        ),
      );
    expect(audits).toHaveLength(1);
  });

  const setClinic = (values: object) =>
    db.update(clinics).set(values).where(eq(clinics.id, clinicId));

  it.each([
    ["module off", () => setClinic({ modules: [...DEFAULT_CLINIC_MODULES] })],
    ["clinic off", () => setClinic({ isActive: false })],
    [
      "cancelled",
      async () => {
        const [row] = await db
          .select()
          .from(anamneses)
          .where(eq(anamneses.clinicId, clinicId));
        await cancelAnamnesisLink(clinicId, patientId, row!.id, owner);
      },
    ],
    ["anonymized", () => anonymizePatient(clinicId, patientId, owner.userId)],
  ])("%s while she fills it in: nothing is written", async (_name, act) => {
    const { code } = await send();
    const session = await open(code);
    await act();
    expect(await saveLink(SLUG, session, { facial_queixa: "x" }, true)).toBe(
      "gone",
    );
    const rows = await db
      .select({ answers: anamneses.answers })
      .from(anamneses)
      .where(eq(anamneses.clinicId, clinicId));
    expect(rows.every((row) => Object.keys(row.answers).length === 0)).toBe(
      true,
    );
  });

  it("unknown questions, long texts and blank submissions are invalid", async () => {
    const { code } = await send();
    const session = await open(code);
    const save = (answers: unknown, submit: boolean) =>
      saveLink(SLUG, session, answers, submit);
    expect(await save({ nada: "x" }, false)).toBe("invalid");
    expect(await save({ facial_queixa: "x".repeat(5001) }, false)).toBe(
      "invalid",
    );
    expect(await save(null, true)).toBe("invalid");
    expect(await save({}, true)).toBe("invalid");
    expect(await save({ facial_queixa: " " }, true)).toBe("invalid");
    expect(await save({}, false)).toBe("saved");
  });

  it("the 31st try from one address in ten minutes is refused", async () => {
    const address = "10.8.0.1";
    const attempt = () => verifyLink(SLUG, "b".repeat(43), BIRTH, address);
    await db.delete(rateLimits).where(eq(rateLimits.key, `ficha:${address}`));
    for (let i = 0; i < 30; i++) expect(await attempt()).toEqual(GONE);
    expect(await attempt()).toEqual({ ok: false, reason: "rate" });
  });
});
