import { eq, like, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { GET as cron } from "@/app/api/cron/assinaturas/route";
import { POST } from "@/app/api/webhooks/zemana-assinatura/route";
import { db, endPools } from "@/db/owner";
import { signupDrafts, users, zemanaSubscriptions } from "@/db/schema";
import { env } from "@/lib/env";
import type { SignupInput } from "@/modules/billing/fields";
import { addOneMonth, billingStage } from "@/modules/billing/rules";
import { startSignup } from "@/modules/billing/signup";

import { otherClinic } from "../helpers/clinic";

// Zemana's Asaas notifications and the daily cron against a fake Asaas:
// nothing leaves the machine. Every record is fictitious.

const DOMAIN = "@webhook-zemana.example.test";
const SLUG = "clinica-webhook-zemana";
const CRON_SECRET = "segredo-ficticio-do-cron-0123456789-abcdef";

type FakePayment = {
  status: string;
  value: number;
  externalReference: string;
  dueDate: string;
  subscription?: string;
  deleted?: boolean;
};

function fakeAsaas() {
  const payments = new Map<string, FakePayment>();
  const calls: { method: string; path: string }[] = [];
  const state = { readError: null as null | number, subscriptionError: false };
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
    calls.push({ method, path });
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
    if (method === "GET" && path === "/subscriptions")
      return json({ data: [] });
    if (method === "POST" && path === "/subscriptions") {
      if (state.subscriptionError) {
        return json({ errors: [{ code: "falha" }] }, 400);
      }
      return json({ id: `sub_${++n}` });
    }
    const ofSub = /^\/subscriptions\/([^/]+)\/payments$/.exec(path);
    if (ofSub && method === "GET") {
      return json({
        data: [...payments]
          .filter(([, p]) => p.subscription === ofSub[1])
          .map(([id, p]) => ({ id, ...p })),
      });
    }
    const one = /^\/payments\/([^/]+)$/.exec(path);
    if (one && method === "GET") {
      if (state.readError)
        return json({ errors: [{ code: "x" }] }, state.readError);
      const payment = payments.get(one[1]!);
      if (!payment) return json({ errors: [{ code: "not_found" }] }, 404);
      return json({ id: one[1], ...payment });
    }
    if (one && method === "DELETE") {
      payments.delete(one[1]!);
      return json({ deleted: true, id: one[1] });
    }
    return json({ errors: [{ code: "not_found" }] }, 404);
  }) as typeof fetch;
  const count = (method: string, path: RegExp) =>
    calls.filter((c) => c.method === method && path.test(c.path)).length;
  return { fetchImpl, payments, calls, state, count };
}

let clinicId: string;
let asaas: ReturnType<typeof fakeAsaas>;

function webhook(
  body: unknown,
  token: string | null = env.ZEMANA_ASAAS_WEBHOOK_TOKEN!,
) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (token !== null) headers["asaas-access-token"] = token;
  return new Request("http://localhost:3000/api/webhooks/zemana-assinatura", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

const paymentEvent = (event: string, id: string) => ({
  event,
  payment: { id },
});

function cronRequest(secret: string | null = CRON_SECRET) {
  return new Request("http://localhost:3000/api/cron/assinaturas", {
    headers: secret === null ? {} : { authorization: `Bearer ${secret}` },
  });
}

async function subscription() {
  const [row] = await db
    .select()
    .from(zemanaSubscriptions)
    .where(eq(zemanaSubscriptions.clinicId, clinicId));
  return row!;
}

// A paying clinic: due 2033-03-01, paid through that day.
async function seedSubscription(
  overrides: Partial<typeof zemanaSubscriptions.$inferInsert> = {},
) {
  await db.insert(zemanaSubscriptions).values({
    clinicId,
    plan: "ponto",
    asaasCustomerId: "cus_seed",
    asaasSubscriptionId: "sub_seed",
    status: "active",
    nextDueDate: "2033-03-01",
    paidThrough: "2033-03-01",
    cpfCnpjHash: "hash-ficticio-webhook",
    ...overrides,
  });
}

function subPayment(
  id: string,
  status: string,
  dueDate = "2033-03-01",
  subscription = "sub_seed",
) {
  asaas.payments.set(id, {
    status,
    value: 69.9,
    externalReference: clinicId,
    dueDate,
    subscription,
  });
}

const todaySp = () => DateTime.now().setZone("America/Sao_Paulo").toISODate()!;

const RUN = Date.now().toString(36);
let seq = 0;
function signupInput(): SignupInput {
  seq += 1;
  const base = String(300_000_000 + seq * 7919)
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
  return {
    businessName: "Estúdio Fictício",
    businessType: "nail_salon",
    whatsappPhone: "(48) 99999-0000",
    slug: `webhook-zemana-${RUN}-${seq}`,
    ownerName: "Dona Fictícia",
    cpfCnpj: base.join(""),
    email: `dona-${seq}${DOMAIN}`,
    password: "senha-ficticia-bem-longa",
    plan: "ponto",
  };
}

beforeEach(async () => {
  await db.execute(sql`truncate table signup_drafts, zemana_subscriptions`);
  await db.delete(users).where(like(users.email, `%${DOMAIN}`));
  clinicId = await otherClinic(SLUG);
  asaas = fakeAsaas();
  vi.stubGlobal("fetch", asaas.fetchImpl);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await db.execute(sql`truncate table signup_drafts, zemana_subscriptions`);
  await db.delete(users).where(like(users.email, `%${DOMAIN}`));
  await endPools();
});

describe("webhook da assinatura", () => {
  it("401 sem o token certo; 503 sem configuração", async () => {
    await seedSubscription();
    subPayment("pay_1", "RECEIVED");
    const body = paymentEvent("PAYMENT_RECEIVED", "pay_1");
    expect((await POST(webhook(body, null))).status).toBe(401);
    expect((await POST(webhook(body, "token-errado"))).status).toBe(401);
    expect(asaas.calls).toEqual([]);

    const saved = env.ZEMANA_ASAAS_WEBHOOK_TOKEN;
    (
      env as { ZEMANA_ASAAS_WEBHOOK_TOKEN?: string }
    ).ZEMANA_ASAAS_WEBHOOK_TOKEN = undefined;
    try {
      expect((await POST(webhook(body))).status).toBe(503);
    } finally {
      (
        env as { ZEMANA_ASAAS_WEBHOOK_TOKEN?: string }
      ).ZEMANA_ASAAS_WEBHOOK_TOKEN = saved;
    }
  });

  it("corpo estranho: 200 sem fazer nada", async () => {
    expect((await POST(webhook({ event: "PAYMENT_RECEIVED" }))).status).toBe(
      200,
    );
    expect(
      (
        await POST(
          webhook({ event: "PAYMENT_RECEIVED", payment: { id: "a b" } }),
        )
      ).status,
    ).toBe(200);
    expect((await POST(webhook({ event: "CUSTOMER_UPDATED" }))).status).toBe(
      200,
    );
    expect(asaas.calls).toEqual([]);
  });

  it("RECEIVED duas vezes: mesmo paid_through", async () => {
    await seedSubscription({ status: "overdue", overdueSince: "2033-03-01" });
    subPayment("pay_1", "RECEIVED");
    const body = paymentEvent("PAYMENT_RECEIVED", "pay_1");
    expect((await POST(webhook(body))).status).toBe(200);
    const first = await subscription();
    expect(first).toMatchObject({
      status: "active",
      overdueSince: null,
      paidThrough: "2033-04-01",
      nextDueDate: "2033-04-01",
    });
    expect((await POST(webhook(body))).status).toBe(200);
    expect(await subscription()).toMatchObject({
      status: "active",
      paidThrough: "2033-04-01",
      nextDueDate: "2033-04-01",
    });
  });

  it("OVERDUE depois de RECEIVED do mesmo pagamento: continua ativa", async () => {
    await seedSubscription();
    subPayment("pay_1", "RECEIVED");
    await POST(webhook(paymentEvent("PAYMENT_RECEIVED", "pay_1")));
    await POST(webhook(paymentEvent("PAYMENT_OVERDUE", "pay_1")));
    expect(await subscription()).toMatchObject({
      status: "active",
      overdueSince: null,
      paidThrough: "2033-04-01",
    });
  });

  it("OVERDUE: vira atrasada com overdue_since no vencimento, sem mudar depois", async () => {
    await seedSubscription();
    subPayment("pay_1", "OVERDUE", "2033-03-01");
    await POST(webhook(paymentEvent("PAYMENT_OVERDUE", "pay_1")));
    expect(await subscription()).toMatchObject({
      status: "overdue",
      overdueSince: "2033-03-01",
      paidThrough: "2033-03-01",
    });
    subPayment("pay_2", "OVERDUE", "2033-04-01");
    await POST(webhook(paymentEvent("PAYMENT_OVERDUE", "pay_2")));
    expect((await subscription()).overdueSince).toBe("2033-03-01");
  });

  it("SUBSCRIPTION_DELETED cancela; assinatura desconhecida é ignorada", async () => {
    await seedSubscription();
    const gone = (id: string) => ({
      event: "SUBSCRIPTION_DELETED",
      subscription: { id },
    });
    expect((await POST(webhook(gone("sub_outra")))).status).toBe(200);
    expect((await subscription()).status).toBe("active");
    expect((await POST(webhook(gone("sub_seed")))).status).toBe(200);
    expect((await subscription()).status).toBe("cancelled");
    expect((await POST(webhook(gone("sub_seed")))).status).toBe(200);
    expect((await subscription()).status).toBe("cancelled");
  });

  it("falha ao ler o pagamento: 500 para a Asaas tentar de novo", async () => {
    await seedSubscription();
    subPayment("pay_1", "RECEIVED");
    asaas.state.readError = 503;
    expect(
      (await POST(webhook(paymentEvent("PAYMENT_RECEIVED", "pay_1")))).status,
    ).toBe(500);
    asaas.state.readError = null;
    expect(
      (await POST(webhook(paymentEvent("PAYMENT_RECEIVED", "pay_1")))).status,
    ).toBe(200);
    expect((await subscription()).paidThrough).toBe("2033-04-01");
  });

  it("Pix do cadastro pago: cria a conta", async () => {
    const started = await startSignup(
      signupInput(),
      "198.51.100.1",
      asaas.fetchImpl,
    );
    if (!started.ok) throw new Error(JSON.stringify(started));
    const [draft] = await db.select().from(signupDrafts);
    asaas.payments.get(draft!.asaasPaymentId)!.status = "RECEIVED";
    const body = paymentEvent("PAYMENT_RECEIVED", draft!.asaasPaymentId);
    expect((await POST(webhook(body))).status).toBe(200);
    expect(
      (
        await db
          .select()
          .from(signupDrafts)
          .where(eq(signupDrafts.id, draft!.id))
      )[0],
    ).toMatchObject({ status: "done" });
    expect(await db.select().from(zemanaSubscriptions)).toHaveLength(1);
    // Repeated: still one account.
    expect((await POST(webhook(body))).status).toBe(200);
    expect(await db.select().from(zemanaSubscriptions)).toHaveLength(1);
  });

  it("RECEIVED de um mês antigo depois de um novo: as datas não voltam", async () => {
    await seedSubscription();
    subPayment("pay_new", "RECEIVED", "2033-04-01");
    subPayment("pay_old", "RECEIVED", "2033-03-01");
    await POST(webhook(paymentEvent("PAYMENT_RECEIVED", "pay_new")));
    await POST(webhook(paymentEvent("PAYMENT_RECEIVED", "pay_old")));
    expect(await subscription()).toMatchObject({
      status: "active",
      paidThrough: "2033-05-01",
      nextDueDate: "2033-05-01",
    });
  });

  it("pagamento estornado é ignorado (decisão: só recebido ou vencido mexe nas datas)", async () => {
    await seedSubscription();
    subPayment("pay_1", "REFUNDED");
    expect(
      (await POST(webhook(paymentEvent("PAYMENT_REFUNDED", "pay_1")))).status,
    ).toBe(200);
    expect(await subscription()).toMatchObject({
      status: "active",
      paidThrough: "2033-03-01",
      nextDueDate: "2033-03-01",
    });
  });

  it("OVERDUE de um mês com mês seguinte já pago (leitura velha): continua ativa", async () => {
    await seedSubscription();
    subPayment("pay_new", "RECEIVED", "2033-04-01");
    await POST(webhook(paymentEvent("PAYMENT_RECEIVED", "pay_new")));
    // Same month already covered: an overdue read made before the payment
    // landed must not undo it.
    subPayment("pay_old", "OVERDUE", "2033-03-01");
    await POST(webhook(paymentEvent("PAYMENT_OVERDUE", "pay_old")));
    subPayment("pay_same", "OVERDUE", "2033-04-01");
    await POST(webhook(paymentEvent("PAYMENT_OVERDUE", "pay_same")));
    expect(await subscription()).toMatchObject({
      status: "active",
      overdueSince: null,
      paidThrough: "2033-05-01",
    });
  });

  it("cancelada que recebe pagamento: continua cancelada, paid_through avança", async () => {
    await seedSubscription({ status: "cancelled" });
    subPayment("pay_1", "RECEIVED");
    await POST(webhook(paymentEvent("PAYMENT_RECEIVED", "pay_1")));
    expect(await subscription()).toMatchObject({
      status: "cancelled",
      paidThrough: "2033-04-01",
    });
  });

  it("PAYMENT_DELETED: pagamento sumido (404) ou marcado apagado dá 200", async () => {
    await seedSubscription();
    expect(
      (await POST(webhook(paymentEvent("PAYMENT_DELETED", "pay_nenhum"))))
        .status,
    ).toBe(200);
    subPayment("pay_1", "RECEIVED");
    asaas.payments.get("pay_1")!.deleted = true;
    expect(
      (await POST(webhook(paymentEvent("PAYMENT_DELETED", "pay_1")))).status,
    ).toBe(200);
    expect(await subscription()).toMatchObject({ paidThrough: "2033-03-01" });
  });
});

describe("rotina diária", () => {
  it("sem o segredo: 401", async () => {
    const saved = env.CRON_SECRET;
    (env as { CRON_SECRET?: string }).CRON_SECRET = CRON_SECRET;
    try {
      expect((await cron(cronRequest(null))).status).toBe(401);
      expect((await cron(cronRequest("errado"))).status).toBe(401);
      expect(asaas.calls).toEqual([]);
    } finally {
      (env as { CRON_SECRET?: string }).CRON_SECRET = saved;
    }
  });

  it("expira o rascunho velho sem pagamento e apaga o Pix; mantém o recente", async () => {
    const old = await startSignup(
      signupInput(),
      "198.51.100.2",
      asaas.fetchImpl,
    );
    const fresh = await startSignup(
      signupInput(),
      "198.51.100.3",
      asaas.fetchImpl,
    );
    if (!old.ok || !fresh.ok) throw new Error("signup");
    await db
      .update(signupDrafts)
      .set({ expiresAt: new Date(Date.now() - 3_600_000) })
      .where(eq(signupDrafts.id, old.draftId));
    const saved = env.CRON_SECRET;
    (env as { CRON_SECRET?: string }).CRON_SECRET = CRON_SECRET;
    try {
      expect((await cron(cronRequest())).status).toBe(200);
    } finally {
      (env as { CRON_SECRET?: string }).CRON_SECRET = saved;
    }
    const status = async (id: string) =>
      (await db.select().from(signupDrafts).where(eq(signupDrafts.id, id)))[0]!
        .status;
    expect(await status(old.draftId)).toBe("expired");
    expect(await status(fresh.draftId)).toBe("pending");
    expect(asaas.count("DELETE", /^\/payments\//)).toBe(1);
  });

  it("rascunho velho já pago vira conta, não expira; uma falha não para as outras", async () => {
    const paid = await startSignup(
      signupInput(),
      "198.51.100.4",
      asaas.fetchImpl,
    );
    const unpaid = await startSignup(
      signupInput(),
      "198.51.100.5",
      asaas.fetchImpl,
    );
    if (!paid.ok || !unpaid.ok) throw new Error("signup");
    const drafts = await db.select().from(signupDrafts);
    const of = (id: string) => drafts.find((d) => d.id === id)!;
    asaas.payments.get(of(paid.draftId).asaasPaymentId)!.status = "RECEIVED";
    await db
      .update(signupDrafts)
      .set({ expiresAt: new Date(Date.now() - 3_600_000) });
    // The first draft in line fails to read; the other ones still run.
    const real = asaas.fetchImpl;
    const failing = of(unpaid.draftId).asaasPaymentId;
    vi.stubGlobal("fetch", (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      if (
        String(input).endsWith(`/payments/${failing}`) &&
        (init?.method ?? "GET") === "GET"
      ) {
        return new Response("{}", { status: 503 });
      }
      return real(input, init);
    }) as typeof fetch);
    const saved = env.CRON_SECRET;
    (env as { CRON_SECRET?: string }).CRON_SECRET = CRON_SECRET;
    try {
      const response = await cron(cronRequest());
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        confirmed: 1,
        failed: 1,
        expired: 0,
      });
    } finally {
      (env as { CRON_SECRET?: string }).CRON_SECRET = saved;
    }
    const status = async (id: string) =>
      (await db.select().from(signupDrafts).where(eq(signupDrafts.id, id)))[0]!
        .status;
    expect(await status(paid.draftId)).toBe("done");
    expect(await status(unpaid.draftId)).toBe("pending");
  });

  it("tenta de novo criar a assinatura que faltava", async () => {
    await seedSubscription({ asaasSubscriptionId: null });
    const saved = env.CRON_SECRET;
    (env as { CRON_SECRET?: string }).CRON_SECRET = CRON_SECRET;
    try {
      expect((await cron(cronRequest())).status).toBe(200);
    } finally {
      (env as { CRON_SECRET?: string }).CRON_SECRET = saved;
    }
    expect((await subscription()).asaasSubscriptionId).toMatch(/^sub_/);
  });

  it("pagamento sem webhook: a rotina lê a Asaas e volta a liberar o painel", async () => {
    const late = DateTime.now()
      .setZone("America/Sao_Paulo")
      .minus({ days: 8 })
      .toISODate()!;
    await seedSubscription({
      status: "overdue",
      nextDueDate: late,
      paidThrough: late,
      overdueSince: late,
    });
    // Paid at Asaas, but the notice never arrived.
    subPayment("pay_1", "RECEIVED", late);
    subPayment("pay_apagado", "RECEIVED", late);
    asaas.payments.get("pay_apagado")!.deleted = true;
    const saved = env.CRON_SECRET;
    (env as { CRON_SECRET?: string }).CRON_SECRET = CRON_SECRET;
    try {
      const response = await cron(cronRequest());
      expect(await response.json()).toMatchObject({
        reconciled: 1,
        failed: 0,
      });
    } finally {
      (env as { CRON_SECRET?: string }).CRON_SECRET = saved;
    }
    const row = await subscription();
    expect(row).toMatchObject({
      status: "active",
      overdueSince: null,
      paidThrough: addOneMonth(late),
      nextDueDate: addOneMonth(late),
    });
    expect(billingStage(row, todaySp())).toBe("ok");
  });

  it("rascunho velho cujo Pix já foi apagado na Asaas: expira sem travar", async () => {
    const old = await startSignup(
      signupInput(),
      "198.51.100.6",
      asaas.fetchImpl,
    );
    if (!old.ok) throw new Error("signup");
    const [draft] = await db.select().from(signupDrafts);
    asaas.payments.delete(draft!.asaasPaymentId);
    await db
      .update(signupDrafts)
      .set({ expiresAt: new Date(Date.now() - 3_600_000) });
    const saved = env.CRON_SECRET;
    (env as { CRON_SECRET?: string }).CRON_SECRET = CRON_SECRET;
    try {
      const response = await cron(cronRequest());
      expect(await response.json()).toMatchObject({ expired: 1, failed: 0 });
    } finally {
      (env as { CRON_SECRET?: string }).CRON_SECRET = saved;
    }
    expect((await db.select().from(signupDrafts))[0]!.status).toBe("expired");
    expect(asaas.count("DELETE", /^\/payments\//)).toBe(0);
  });
});
