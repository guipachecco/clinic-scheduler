import { eq, like, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { pollSignupAction } from "@/app/(zemana)/comecar/actions";

import { db, endPools } from "@/db/owner";
import { clinics, signupDrafts, users, zemanaSubscriptions } from "@/db/schema";
import { auth } from "@/lib/auth";
import { planModules } from "@/modules/billing/plan-modules";
import { addOneMonth, planPriceCents } from "@/modules/billing/rules";
import {
  confirmSignup,
  getSignupPix,
  startSignup,
} from "@/modules/billing/signup";
import type { SignupInput } from "@/modules/billing/fields";
import { ensureSubscription } from "@/modules/billing/subscriptions";

import { otherClinic } from "../helpers/clinic";

// Self-signup against a fake Asaas: nothing leaves the machine. Every record
// is fictitious (example.test e-mails, generated CPFs).

const DOMAIN = "@signup.example.test";
const PASSWORD = "senha-ficticia-bem-longa";

type FakePayment = {
  status: string;
  value: number;
  externalReference: string;
  dueDate: string;
};

function fakeAsaas() {
  const payments = new Map<string, FakePayment>();
  const calls: { method: string; path: string; body: unknown }[] = [];
  const subscriptions: { id: string; customer: string }[] = [];
  const state = {
    subscriptionError: null as null | number,
    // Asaas creates it, but the answer never arrives (timeout).
    subscriptionLost: false,
  };
  let n = 0;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const path = url.pathname.replace(/^.*\/v3/, "");
    calls.push({ method, path, body });
    if (method === "POST" && path === "/customers") {
      return json({ id: `cus_${++n}` });
    }
    if (method === "POST" && path === "/payments") {
      const id = `pay_${++n}`;
      payments.set(id, {
        status: "PENDING",
        value: body.value,
        externalReference: body.externalReference,
        dueDate: body.dueDate,
      });
      return json({ id, ...payments.get(id) });
    }
    if (method === "POST" && path === "/subscriptions") {
      if (state.subscriptionError) {
        return json({ errors: [{ code: "falha" }] }, state.subscriptionError);
      }
      const id = `sub_${++n}`;
      subscriptions.push({ id, customer: body.customer });
      if (state.subscriptionLost) {
        throw new DOMException("timeout fictício", "TimeoutError");
      }
      return json({ id });
    }
    if (method === "GET" && path === "/subscriptions") {
      const customer = url.searchParams.get("customer");
      return json({
        data: subscriptions
          .filter((s) => s.customer === customer)
          .map((s) => ({ id: s.id, status: "ACTIVE", deleted: false })),
      });
    }
    const qr = /^\/payments\/([^/]+)\/pixQrCode$/.exec(path);
    if (qr && method === "GET") {
      return json({
        payload: `copia-e-cola-${qr[1]}`,
        encodedImage: "aW1hZ2Vt",
        expirationDate: "2099-01-01 23:59:59",
      });
    }
    const refund = /^\/payments\/([^/]+)\/refund$/.exec(path);
    if (refund && method === "POST") {
      const payment = payments.get(refund[1]!)!;
      payment.status = "REFUNDED";
      return json({ id: refund[1], ...payment });
    }
    const read = /^\/payments\/([^/]+)$/.exec(path);
    if (read && method === "GET") {
      const payment = payments.get(read[1]!);
      if (!payment) return json({ errors: [{ code: "not_found" }] }, 404);
      return json({ id: read[1], ...payment });
    }
    return json({ errors: [{ code: "not_found" }] }, 404);
  }) as typeof fetch;
  const count = (method: string, path: RegExp) =>
    calls.filter((c) => c.method === method && path.test(c.path)).length;
  const pay = (id: string) => (payments.get(id)!.status = "RECEIVED");
  return { fetchImpl, payments, calls, state, count, pay };
}

// A valid fictitious CPF built from 9 digits.
function cpf(seed: number) {
  const base = String(100_000_000 + seed)
    .slice(-9)
    .split("")
    .map(Number);
  const digit = (d: number[]) => {
    const sum = d.reduce((acc, v, i) => acc + v * (d.length + 1 - i), 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  base.push(digit(base));
  base.push(digit(base));
  return base.join("");
}

let seq = 0;
function input(overrides: Partial<SignupInput> = {}): SignupInput {
  seq += 1;
  return {
    businessName: "Estúdio Fictício",
    businessType: "nail_salon",
    whatsappPhone: "(48) 99999-0000",
    slug: `cadastro-teste-${seq}`,
    ownerName: "Dona Fictícia",
    cpfCnpj: cpf(seq * 7919),
    email: `dona-${seq}${DOMAIN}`,
    password: PASSWORD,
    plan: "ponto",
    ...overrides,
  };
}
const ip = () => `198.51.100.${seq}`;

async function draftOf(id: string) {
  const [row] = await db
    .select()
    .from(signupDrafts)
    .where(eq(signupDrafts.id, id));
  return row!;
}

async function started(asaas: ReturnType<typeof fakeAsaas>, data = input()) {
  const result = await startSignup(data, ip(), asaas.fetchImpl);
  if (!result.ok) throw new Error(JSON.stringify(result));
  return { draftId: result.draftId, data };
}

const todaySp = () => DateTime.now().setZone("America/Sao_Paulo").toISODate()!;

beforeEach(async () => {
  await db.execute(sql`truncate table signup_drafts, zemana_subscriptions`);
  await db.delete(users).where(like(users.email, `%${DOMAIN}`));
});

afterAll(async () => {
  await db.execute(sql`truncate table signup_drafts, zemana_subscriptions`);
  await endPools();
});

describe("startSignup", () => {
  it("stores a draft and creates a R$ 5 Pix due tomorrow", async () => {
    const asaas = fakeAsaas();
    const { draftId, data } = await started(asaas);

    const pix = asaas.calls.find(
      (c) => c.method === "POST" && c.path === "/payments",
    )!.body as Record<string, unknown>;
    expect(pix).toMatchObject({
      billingType: "PIX",
      value: 5,
      dueDate: DateTime.now()
        .setZone("America/Sao_Paulo")
        .plus({ days: 1 })
        .toISODate(),
      externalReference: `signup:${draftId}`,
    });

    const draft = await draftOf(draftId);
    expect(draft).toMatchObject({
      status: "pending",
      slug: data.slug,
      email: data.email,
      whatsappPhone: "+5548999990000",
      cpfCnpjLast4: data.cpfCnpj.slice(-4),
    });
    expect(draft.passwordHash).not.toContain(PASSWORD);
    // No full CPF anywhere in the row.
    expect(JSON.stringify(draft)).not.toContain(data.cpfCnpj);

    const shown = await getSignupPix(draftId, asaas.fetchImpl);
    expect(shown).toMatchObject({
      status: "pending",
      businessName: data.businessName,
      businessType: data.businessType,
      slug: data.slug,
      email: data.email,
      pix: { payload: `copia-e-cola-${draft.asaasPaymentId}` },
      // The screen stops asking once the draft expires.
      expiresAt: draft.expiresAt.toISOString(),
    });
  });

  it("answers a form error when Asaas times out", async () => {
    const timeout = (async () => {
      throw new DOMException("timeout fictício", "TimeoutError");
    }) as typeof fetch;
    expect(await startSignup(input(), ip(), timeout)).toEqual({
      ok: false,
      formError:
        "Não foi possível gerar o Pix agora. Tente de novo em alguns minutos.",
    });
    expect(await db.select().from(signupDrafts)).toEqual([]);
  });

  it("refuses an invalid CPF, a reserved or taken slug", async () => {
    const asaas = fakeAsaas();
    const bad = await startSignup(
      input({ cpfCnpj: "111.111.111-11" }),
      ip(),
      asaas.fetchImpl,
    );
    expect(bad).toMatchObject({
      ok: false,
      fieldErrors: { cpfCnpj: expect.any(String) },
    });

    const reserved = await startSignup(
      input({ slug: "comecar" }),
      ip(),
      asaas.fetchImpl,
    );
    expect(reserved).toMatchObject({
      ok: false,
      fieldErrors: { slug: expect.any(String) },
    });

    const taken = input();
    await otherClinic(taken.slug);
    const result = await startSignup(taken, ip(), asaas.fetchImpl);
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { slug: expect.any(String) },
    });
    expect(asaas.calls).toEqual([]);
  });

  it("says which account already uses the e-mail", async () => {
    const asaas = fakeAsaas();
    const owner = input();
    const { draftId } = await started(asaas, owner);
    asaas.pay((await draftOf(draftId)).asaasPaymentId);
    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");

    const again = await startSignup(
      input({ email: owner.email }),
      ip(),
      asaas.fetchImpl,
    );
    expect(again).toEqual({
      ok: false,
      fieldErrors: { email: "Esse e-mail já tem conta. Entrar?" },
    });

    const clientEmail = `cliente-${seq}${DOMAIN}`;
    await db
      .insert(users)
      .values({ email: clientEmail, name: "Cliente Fictícia", role: "client" });
    const client = await startSignup(
      input({ email: clientEmail }),
      ip(),
      asaas.fetchImpl,
    );
    expect(client).toEqual({
      ok: false,
      fieldErrors: {
        email:
          "Esse e-mail já é usado na sua conta de cliente. Use outro e-mail para o seu negócio.",
      },
    });
  });

  it("gives the R$ 5 month once per CPF/CNPJ", async () => {
    const asaas = fakeAsaas();
    const first = input();
    const { draftId } = await started(asaas, first);
    asaas.pay((await draftOf(draftId)).asaasPaymentId);
    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");

    const again = await startSignup(
      input({ cpfCnpj: first.cpfCnpj }),
      ip(),
      asaas.fetchImpl,
    );
    expect(again).toEqual({
      ok: false,
      fieldErrors: {
        cpfCnpj: "Esse CPF/CNPJ já usou o primeiro mês por R$ 5.",
      },
    });
  });
});

describe("confirmSignup", () => {
  it("creates clinic, owner and subscription once the Pix is paid", async () => {
    const asaas = fakeAsaas();
    const { draftId, data } = await started(asaas);
    const draft = await draftOf(draftId);
    asaas.pay(draft.asaasPaymentId);

    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");

    const [clinic] = await db
      .select()
      .from(clinics)
      .where(eq(clinics.slug, data.slug));
    expect(clinic).toMatchObject({
      name: data.businessName,
      businessType: "nail_salon",
      whatsappPhone: "+5548999990000",
    });
    const [owner] = await db
      .select()
      .from(users)
      .where(eq(users.email, data.email));
    expect(owner).toMatchObject({ role: "admin", clinicId: clinic!.id });
    const signedIn = await auth.api.signInEmail({
      body: { email: data.email, password: PASSWORD },
    });
    expect(signedIn.user.id).toBe(owner!.id);

    const due = addOneMonth(todaySp());
    const [sub] = await db
      .select()
      .from(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.clinicId, clinic!.id));
    expect(sub).toMatchObject({
      plan: "ponto",
      status: "active",
      asaasCustomerId: draft.asaasCustomerId,
      cpfCnpjHash: draft.cpfCnpjHash,
      nextDueDate: due,
      paidThrough: due,
    });
    expect(sub!.asaasSubscriptionId).toMatch(/^sub_/);
    const created = asaas.calls.find(
      (c) => c.method === "POST" && c.path === "/subscriptions",
    )!;
    expect(created.body).toMatchObject({
      customer: draft.asaasCustomerId,
      billingType: "PIX",
      value: planPriceCents("ponto", due) / 100,
      nextDueDate: due,
      externalReference: clinic!.id,
    });

    expect(await draftOf(draftId)).toMatchObject({
      status: "done",
      clinicId: clinic!.id,
    });
    // Repeated: nothing new.
    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");
    expect(asaas.count("POST", /^\/subscriptions$/)).toBe(1);
  });

  it.each(["virgula", "ponto", "ponto-final"] as const)(
    "the %s plan starts with its own modules",
    async (plan) => {
      const asaas = fakeAsaas();
      const { draftId, data } = await started(asaas, {
        ...input(),
        plan,
      });
      asaas.pay((await draftOf(draftId)).asaasPaymentId);
      expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");
      const [clinic] = await db
        .select({ modules: clinics.modules })
        .from(clinics)
        .where(eq(clinics.slug, data.slug));
      expect(clinic!.modules).toEqual(planModules(plan));
    },
  );

  it("creates one clinic when confirmed twice at once", async () => {
    const asaas = fakeAsaas();
    const { draftId, data } = await started(asaas);
    asaas.pay((await draftOf(draftId)).asaasPaymentId);

    const results = await Promise.all([
      confirmSignup(draftId, asaas.fetchImpl),
      confirmSignup(draftId, asaas.fetchImpl),
    ]);
    expect(results).toEqual(["done", "done"]);
    const rows = await db
      .select()
      .from(clinics)
      .where(like(clinics.slug, `${data.slug}%`));
    expect(rows).toHaveLength(1);
    expect(asaas.count("POST", /^\/subscriptions$/)).toBe(1);
  });

  it("waits while the Pix is not paid", async () => {
    const asaas = fakeAsaas();
    const { draftId, data } = await started(asaas);

    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("pending");
    expect(
      await db.select().from(clinics).where(eq(clinics.slug, data.slug)),
    ).toEqual([]);
    expect(
      await db.select().from(users).where(eq(users.email, data.email)),
    ).toEqual([]);
    expect((await draftOf(draftId)).status).toBe("pending");
  });

  it("polls Asaas at most 20 times a minute per draft", async () => {
    const asaas = fakeAsaas();
    const { draftId } = await started(asaas);
    vi.stubGlobal("fetch", asaas.fetchImpl);
    try {
      for (let i = 0; i < 21; i++) {
        expect(await pollSignupAction(draftId)).toBe("pending");
      }
    } finally {
      vi.unstubAllGlobals();
    }
    expect(asaas.count("GET", /^\/payments\/[^/]+$/)).toBe(20);
  });

  it("answers not_found for an unknown draft", async () => {
    const asaas = fakeAsaas();
    expect(
      await confirmSignup(
        "00000000-0000-4000-8000-000000000000",
        asaas.fetchImpl,
      ),
    ).toBe("not_found");
  });

  it("still creates the account when the draft expired but was paid", async () => {
    const asaas = fakeAsaas();
    const { draftId } = await started(asaas);
    await db
      .update(signupDrafts)
      .set({ expiresAt: new Date("2000-01-01T00:00:00Z") })
      .where(eq(signupDrafts.id, draftId));
    asaas.pay((await draftOf(draftId)).asaasPaymentId);

    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");
  });

  it("refunds when the e-mail got an account meanwhile", async () => {
    const asaas = fakeAsaas();
    const { draftId, data } = await started(asaas);
    await db
      .insert(users)
      .values({ email: data.email, name: "Outra Pessoa", role: "client" });
    const draft = await draftOf(draftId);
    asaas.pay(draft.asaasPaymentId);

    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("refunded");
    expect(
      asaas.count(
        "POST",
        new RegExp(`^/payments/${draft.asaasPaymentId}/refund$`),
      ),
    ).toBe(1);
    expect((await draftOf(draftId)).status).toBe("refunded");
    expect(
      await db.select().from(clinics).where(eq(clinics.slug, data.slug)),
    ).toEqual([]);
    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("refunded");
    expect(asaas.count("POST", /\/refund$/)).toBe(1);
  });

  it("adds -2 when the address got taken meanwhile", async () => {
    const asaas = fakeAsaas();
    const { draftId, data } = await started(asaas);
    await otherClinic(data.slug);
    asaas.pay((await draftOf(draftId)).asaasPaymentId);

    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");
    const [clinic] = await db
      .select()
      .from(clinics)
      .where(eq(clinics.slug, `${data.slug}-2`));
    expect(clinic?.name).toBe(data.businessName);
  });
});

describe("ensureSubscription", () => {
  it("keeps the account when Asaas fails and fills the id once later", async () => {
    const asaas = fakeAsaas();
    const { draftId } = await started(asaas);
    asaas.pay((await draftOf(draftId)).asaasPaymentId);
    asaas.state.subscriptionError = 500;

    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");
    const { clinicId } = await draftOf(draftId);
    const read = async () =>
      (
        await db
          .select()
          .from(zemanaSubscriptions)
          .where(eq(zemanaSubscriptions.clinicId, clinicId!))
      )[0]!;
    expect((await read()).asaasSubscriptionId).toBeNull();

    asaas.state.subscriptionError = null;
    await Promise.all([
      ensureSubscription(clinicId!, asaas.fetchImpl),
      ensureSubscription(clinicId!, asaas.fetchImpl),
    ]);
    await ensureSubscription(clinicId!, asaas.fetchImpl);
    expect((await read()).asaasSubscriptionId).toMatch(/^sub_/);
    // One failed try, then exactly one created.
    expect(asaas.count("POST", /^\/subscriptions$/)).toBe(2);
  });

  it("adopts a subscription created at Asaas whose answer was lost", async () => {
    const asaas = fakeAsaas();
    const { draftId } = await started(asaas);
    asaas.pay((await draftOf(draftId)).asaasPaymentId);
    asaas.state.subscriptionLost = true;

    // The account was committed: a lost answer is not the owner's problem.
    expect(await confirmSignup(draftId, asaas.fetchImpl)).toBe("done");
    const { clinicId } = await draftOf(draftId);
    const [before] = await db
      .select()
      .from(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.clinicId, clinicId!));
    expect(before!.asaasSubscriptionId).toBeNull();

    asaas.state.subscriptionLost = false;
    await ensureSubscription(clinicId!, asaas.fetchImpl);
    const [after] = await db
      .select()
      .from(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.clinicId, clinicId!));
    const created = asaas.calls.filter(
      (c) => c.method === "POST" && c.path === "/subscriptions",
    );
    expect(created).toHaveLength(1);
    expect(after!.asaasSubscriptionId).toMatch(/^sub_/);
    expect(asaas.count("GET", /^\/subscriptions$/)).toBeGreaterThan(0);
  });
});
