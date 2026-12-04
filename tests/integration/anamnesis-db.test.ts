import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { authDb, clientDb, inClinic, platformDb } from "@/db/client";
import { db, endPools } from "@/db/owner";
import { anamneses, clinicalLinks, clinics, patients } from "@/db/schema";
import { getClinic } from "@/modules/clinics/clinics";

import { CLINIC, otherClinic } from "../helpers/clinic";
import { unlocked } from "../helpers/unlocked";

// The anamnesis table and the clinic flag that turns it on. Every record is
// fictitious.

let other: string;
let patientA: string;
let patientB: string;

async function pgCode(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    return e.cause?.code ?? e.code;
  }
  return undefined;
}

async function patient(clinicId: string, name: string, phone: string) {
  const [row] = await db
    .insert(patients)
    .values({
      clinicId,
      name,
      nameNormalized: name.toLowerCase(),
      phone,
    })
    .returning({ id: patients.id });
  return row!.id;
}

beforeAll(async () => {
  other = await otherClinic();
  patientA = await patient(CLINIC, "Paciente Anamnese A", "+5511900000201");
  patientB = await patient(other, "Paciente Anamnese B", "+5511900000202");
});

afterAll(async () => {
  await unlocked((tx) =>
    tx
      .delete(anamneses)
      .where(inArray(anamneses.patientId, [patientA, patientB])),
  );
  await db.delete(patients).where(inArray(patients.id, [patientA, patientB]));
  await endPools();
});

describe("anamnesis database", () => {
  it("grais has the anamnesis on, other clinics do not", async () => {
    expect((await getClinic(CLINIC))?.anamnesisTemplate).toBe(
      "integrativa-ads-v1",
    );
    expect((await getClinic(other))?.anamnesisTemplate).toBeNull();
  });

  it("panel sees only its clinic's anamneses", async () => {
    await db.insert(anamneses).values([
      {
        clinicId: CLINIC,
        patientId: patientA,
        template: "integrativa-ads-v1",
        takenOn: "2026-11-10",
      },
      {
        clinicId: other,
        patientId: patientB,
        template: "integrativa-ads-v1",
        takenOn: "2026-11-10",
      },
    ]);
    const seen = await inClinic(CLINIC, (tx) => tx.select().from(anamneses));
    expect(seen.map((row) => row.patientId)).toEqual([patientA]);
    expect(seen[0]!.status).toBe("in_progress");
    expect(seen[0]!.answers).toEqual({});
  });

  it("an anamnesis cannot point at another clinic's patient", async () => {
    const code = await pgCode(
      db.insert(anamneses).values({
        clinicId: CLINIC,
        patientId: patientB,
        template: "integrativa-ads-v1",
        takenOn: "2026-11-10",
      }),
    );
    expect(code).toBe("23503");
  });

  it("answers over 200 KB are refused", async () => {
    const code = await pgCode(
      db.insert(anamneses).values({
        clinicId: CLINIC,
        patientId: patientA,
        template: "integrativa-ads-v1",
        takenOn: "2026-11-10",
        answers: { queixa: "x".repeat(250_000) },
      }),
    );
    expect(code).toBe("23514");
  });
});

const DAY = 86_400_000;

async function clinical(
  status: "in_progress" | "completed" = "in_progress",
  template = "facial-v1",
) {
  const [row] = await db
    .insert(anamneses)
    .values({
      clinicId: CLINIC,
      patientId: patientA,
      template,
      takenOn: "2026-11-10",
      status,
    })
    .returning({ id: anamneses.id });
  return row!.id;
}

const link = (anamnesisId: string, code: string, clinicId = CLINIC) =>
  db.insert(clinicalLinks).values({
    clinicId,
    anamnesisId,
    codeHash: code,
    expiresAt: new Date(Date.now() + DAY),
  });

describe("clinical record database", () => {
  it("the module is off by default and accepted by the check", async () => {
    const [row] = await db
      .select({ modules: clinics.modules })
      .from(clinics)
      .where(eq(clinics.id, other));
    expect(row!.modules).not.toContain("clinical");
    await db
      .update(clinics)
      .set({ modules: [...row!.modules, "clinical"] })
      .where(eq(clinics.id, other));
    await db
      .update(clinics)
      .set({ modules: row!.modules })
      .where(eq(clinics.id, other));
  });

  it.each([
    ["app_client", clientDb],
    ["app_auth", authDb],
    ["app_platform", platformDb],
  ])("%s reads neither links nor anamneses", async (_role, database) => {
    expect(await pgCode(database.select().from(clinicalLinks))).toBe("42501");
    expect(await pgCode(database.select().from(anamneses))).toBe("42501");
  });

  it("the panel of another clinic sees no link", async () => {
    await link(await clinical(), "hash-isolamento");
    const codes = async (clinicId: string) =>
      (await inClinic(clinicId, (tx) => tx.select().from(clinicalLinks))).map(
        (row) => row.codeHash,
      );
    expect(await codes(CLINIC)).toContain("hash-isolamento");
    expect(await codes(other)).toEqual([]);
  });

  it("a link cannot point at another clinic's anamnesis", async () => {
    const id = await clinical();
    expect(await pgCode(link(id, "hash-outra", other))).toBe("23503");
  });

  it("an anamnesis has one active link at a time", async () => {
    const id = await clinical();
    await link(id, "hash-1");
    expect(await pgCode(link(id, "hash-2"))).toBe("23505");
    await db
      .update(clinicalLinks)
      .set({ cancelledAt: new Date() })
      .where(eq(clinicalLinks.anamnesisId, id));
    await link(id, "hash-3");
  });

  it("a completed clinical anamnesis refuses update and delete", async () => {
    const id = await clinical("completed");
    const where = eq(anamneses.id, id);
    const update = (values: object) =>
      pgCode(
        inClinic(CLINIC, (tx) => tx.update(anamneses).set(values).where(where)),
      );
    expect(await update({ answers: { facial_queixa: "x" } })).toBe("23514");
    expect(await update({ status: "in_progress" })).toBe("23514");
    expect(await update({ template: "integrativa-ads-v1" })).toBe("23514");
    expect(
      await pgCode(inClinic(CLINIC, (tx) => tx.delete(anamneses).where(where))),
    ).toBe("23514");
  });

  it("a completed clinical anamnesis may follow its patient", async () => {
    const id = await clinical("completed");
    const [target] = await db
      .insert(patients)
      .values({
        clinicId: CLINIC,
        name: "Paciente Anamnese C",
        nameNormalized: "paciente anamnese c",
        phone: "+5511900000203",
      })
      .returning({ id: patients.id });
    await inClinic(CLINIC, (tx) =>
      tx
        .update(anamneses)
        .set({ patientId: target!.id })
        .where(eq(anamneses.id, id)),
    );
    await unlocked((tx) => tx.delete(anamneses).where(eq(anamneses.id, id)));
    await db.delete(patients).where(eq(patients.id, target!.id));
  });

  it("a completed integrative anamnesis stays editable and deletable", async () => {
    const id = await clinical("completed", "integrativa-ads-v1");
    await inClinic(CLINIC, async (tx) => {
      await tx
        .update(anamneses)
        .set({ status: "in_progress" })
        .where(eq(anamneses.id, id));
      await tx.delete(anamneses).where(eq(anamneses.id, id));
    });
    expect(
      await db.select().from(anamneses).where(eq(anamneses.id, id)),
    ).toEqual([]);
  });

  it("only app_client runs the link functions, only app_platform the usage", async () => {
    const result = await db.execute<{
      role: string;
      fn: string;
      allowed: boolean;
    }>(sql`
      select r.role, f.fn, has_function_privilege(r.role, f.fn, 'execute') as allowed
      from unnest(array['app_client','app_auth','app_panel','app_platform']) as r(role),
           unnest(array[
             'clinical_link_open(text,text,text)',
             'clinical_link_verify(text,text,date,text)',
             'clinical_link_read(text,text)',
             'clinical_link_save(text,text,jsonb,boolean)',
             'platform_clinical_usage()'
           ]) as f(fn)`);
    const allowed = result.rows
      .filter((row) => row.allowed)
      .map((row) => `${row.role} ${row.fn.split("(")[0]}`)
      .sort();
    expect(allowed).toEqual([
      "app_client clinical_link_read",
      "app_client clinical_link_save",
      "app_client clinical_link_verify",
      "app_platform platform_clinical_usage",
    ]);
  });
});
