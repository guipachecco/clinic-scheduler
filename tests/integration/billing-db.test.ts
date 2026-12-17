import { readFileSync } from "node:fs";

import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { inClinic } from "@/db/client";
import { findPgError } from "@/db/errors";
import { db, endPools } from "@/db/owner";
import { clinics, signupDrafts, zemanaSubscriptions } from "@/db/schema";
import { RESERVED_SLUGS } from "@/modules/clinics/fields";
import type { ClinicModule } from "@/modules/clinics/modules";

import { CLINIC, otherClinic } from "../helpers/clinic";

// Migration 0054: the self-signup draft and the Zemana subscription of a
// clinic. Every record is fictitious.

let clinicB: string;
const HASH_SUB = "teste-billing-sub-";
const HASH_DRAFT = "teste-billing-draft";

const draft = (n: number, status: "paid" | "pending") => ({
  businessName: "Negócio Fictício",
  businessType: "clinic" as const,
  whatsappPhone: "5548999990000",
  slug: `teste-billing-${n}`,
  ownerName: "Dona Fictícia",
  email: `billing-${n}@example.com`,
  passwordHash: "hash",
  plan: "ponto",
  cpfCnpjHash: HASH_DRAFT,
  cpfCnpjLast4: "0001",
  asaasCustomerId: "cus_x",
  asaasPaymentId: `pay_billing_test_${n}`,
  status,
  expiresAt: new Date(Date.now() + 86_400_000),
});

async function clean() {
  await db.delete(signupDrafts).where(eq(signupDrafts.cpfCnpjHash, HASH_DRAFT));
  await db
    .delete(zemanaSubscriptions)
    .where(
      inArray(zemanaSubscriptions.cpfCnpjHash, [
        HASH_SUB + "a",
        HASH_SUB + "b",
      ]),
    );
}

beforeAll(async () => {
  clinicB = await otherClinic();
  await clean();
  await db.insert(zemanaSubscriptions).values([
    {
      clinicId: CLINIC,
      plan: "ponto",
      asaasCustomerId: "cus_a",
      status: "active",
      cpfCnpjHash: HASH_SUB + "a",
    },
    {
      clinicId: clinicB,
      plan: "ponto",
      asaasCustomerId: "cus_b",
      status: "active",
      cpfCnpjHash: HASH_SUB + "b",
    },
  ]);
});

afterAll(async () => {
  await clean();
  await endPools();
});

describe("billing tables", () => {
  it("lets the panel read only its own clinic's subscription", async () => {
    const rows = await inClinic(CLINIC, (tx) =>
      tx.select().from(zemanaSubscriptions),
    );
    expect(rows.map((r) => r.clinicId)).toEqual([CLINIC]);
  });

  it("gives the panel no access to signup drafts", async () => {
    const error = await inClinic(CLINIC, (tx) =>
      tx.select().from(signupDrafts),
    ).catch((e: unknown) => e);
    expect(findPgError(error)?.code).toBe("42501");
  });

  it("refuses two paid drafts of the same CPF/CNPJ", async () => {
    await db.insert(signupDrafts).values(draft(1, "paid"));
    const error = await db
      .insert(signupDrafts)
      .values(draft(2, "paid"))
      .catch((e: unknown) => e);
    expect(findPgError(error)?.code).toBe("23505");
    // A pending one is fine.
    await db.insert(signupDrafts).values(draft(3, "pending"));
  });

  // Migration 0055: a plan change asked for, and the plan of before.
  it("refuses half a scheduled change and an unknown plan", async () => {
    const set = (values: Partial<typeof zemanaSubscriptions.$inferInsert>) =>
      db
        .update(zemanaSubscriptions)
        .set(values)
        .where(eq(zemanaSubscriptions.clinicId, CLINIC))
        .catch((e: unknown) => e);
    for (const values of [
      { pendingPlan: "ponto" },
      { planChangeOn: "2033-03-01" },
      { pendingPlan: "gratis", planChangeOn: "2033-03-01" },
      { previousPlan: "ponto" },
      { previousPlan: "gratis", planChangedOn: "2033-03-01" },
    ]) {
      expect(findPgError(await set(values))?.code).toBe("23514");
    }
  });

  it("never lets the panel change its own subscription", async () => {
    const error = await inClinic(CLINIC, (tx) =>
      tx.update(zemanaSubscriptions).set({ plan: "ponto-final" }),
    ).catch((e: unknown) => e);
    expect(findPgError(error)?.code).toBe("42501");
  });

  it("migration 0055 takes nothing from the clinics of before", async () => {
    const updates = readFileSync("drizzle/0055_limites_por_plano.sql", "utf8")
      .split("--> statement-breakpoint")
      .filter((part) => /^UPDATE "clinics"/m.test(part));
    expect(updates).toHaveLength(2);
    const cases: [ClinicModule[], ClinicModule[]][] = [
      [["finance"], ["finance", "sales", "team"]],
      [[], ["team"]],
      [
        ["finance", "sales", "team"],
        ["finance", "sales", "team"],
      ],
    ];
    const [before] = await db
      .select({ modules: clinics.modules })
      .from(clinics)
      .where(eq(clinics.id, clinicB));
    try {
      for (const [from, to] of cases) {
        await db
          .update(clinics)
          .set({ modules: from })
          .where(eq(clinics.id, clinicB));
        for (const update of updates) await db.execute(sql.raw(update));
        const [after] = await db
          .select({ modules: clinics.modules })
          .from(clinics)
          .where(eq(clinics.id, clinicB));
        expect(after!.modules).toEqual(to);
      }
    } finally {
      await db
        .update(clinics)
        .set({ modules: before!.modules })
        .where(eq(clinics.id, clinicB));
    }
  });

  it("reserves /comecar", () => {
    expect(RESERVED_SLUGS.has("comecar")).toBe(true);
  });
});
