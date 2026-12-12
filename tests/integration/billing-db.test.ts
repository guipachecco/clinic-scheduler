import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { inClinic } from "@/db/client";
import { findPgError } from "@/db/errors";
import { db, endPools } from "@/db/owner";
import { signupDrafts, zemanaSubscriptions } from "@/db/schema";
import { RESERVED_SLUGS } from "@/modules/clinics/fields";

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

  it("reserves /comecar", () => {
    expect(RESERVED_SLUGS.has("comecar")).toBe(true);
  });
});
