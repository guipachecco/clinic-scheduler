import { and, eq, ne, sql } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { GET as cron } from "@/app/api/cron/assinaturas/route";
import type { PlanId } from "@/app/landing/pricing";
import { db, endPools } from "@/db/owner";
import {
  auditLogs,
  clinics,
  professionals,
  users,
  zemanaSubscriptions,
} from "@/db/schema";
import { env } from "@/lib/env";
import { cancelZemanaSubscription } from "@/modules/billing/panel";
import { applyDuePlanChanges, changePlan } from "@/modules/billing/plan-change";
import { planModules } from "@/modules/billing/plan-modules";
import {
  ensureSubscription,
  handleZemanaSubscriptionGone,
} from "@/modules/billing/subscriptions";

import { defaultProfessional, otherClinic } from "../helpers/clinic";

// Going up and down between plans against a fake Asaas: nothing leaves the
// machine. Every record is fictitious.

const SLUG = "clinica-troca-plano";
const EMAIL = "admin-troca-plano@example.com";
const DUE = "2033-03-01";
const TODAY = "2033-02-10";
const CRON_SECRET = "segredo-ficticio-do-cron-0123456789-abcdef";

let clinicId: string;
let actorId: string;

function fakeAsaas({ failing = false } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname.replace(/^.*\/v3/, "");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    if (failing) return Response.json({ errors: [] }, { status: 500 });
    if (method === "GET") return Response.json({ data: [] });
    return Response.json({ id: "sub_novo", deleted: method === "DELETE" });
  }) as typeof fetch;
  const puts = () => calls.filter((call) => call.method === "PUT");
  return { fetchImpl, calls, puts };
}

async function row() {
  const [found] = await db
    .select()
    .from(zemanaSubscriptions)
    .where(eq(zemanaSubscriptions.clinicId, clinicId));
  return found!;
}

async function modules() {
  const [found] = await db
    .select({ modules: clinics.modules })
    .from(clinics)
    .where(eq(clinics.id, clinicId));
  return found!.modules;
}

const audits = () =>
  db
    .select()
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.clinicId, clinicId),
        eq(auditLogs.action, "subscription.plan_changed"),
      ),
    );

async function seed(
  plan: PlanId,
  overrides: Partial<typeof zemanaSubscriptions.$inferInsert> = {},
) {
  await db.insert(zemanaSubscriptions).values({
    clinicId,
    plan,
    asaasCustomerId: "cus_troca",
    asaasSubscriptionId: "sub_troca",
    status: "active",
    nextDueDate: DUE,
    paidThrough: DUE,
    cpfCnpjHash: "hash-ficticio-troca-plano",
    ...overrides,
  });
  await db
    .update(clinics)
    .set({ modules: planModules(plan) })
    .where(eq(clinics.id, clinicId));
}

async function secondProfessional() {
  await db
    .insert(professionals)
    .values({ clinicId, name: "Segunda Fictícia", sortOrder: 1 });
}

const change = (
  to: PlanId,
  asaas = fakeAsaas(),
  today = TODAY,
): ReturnType<typeof changePlan> =>
  changePlan(clinicId, to, actorId, { today, fetchImpl: asaas.fetchImpl });

const activeCount = async () =>
  (
    await db
      .select({ id: professionals.id })
      .from(professionals)
      .where(
        and(
          eq(professionals.clinicId, clinicId),
          eq(professionals.isActive, true),
        ),
      )
  ).length;

async function clear() {
  await db
    .delete(zemanaSubscriptions)
    .where(eq(zemanaSubscriptions.clinicId, clinicId));
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, clinicId));
  const first = await defaultProfessional(clinicId);
  await db
    .delete(professionals)
    .where(
      and(eq(professionals.clinicId, clinicId), ne(professionals.id, first.id)),
    );
}

beforeAll(async () => {
  clinicId = await otherClinic(SLUG);
  await clear();
  await db.delete(users).where(eq(users.email, EMAIL));
  const [user] = await db
    .insert(users)
    .values({ name: "Admin Fictícia", email: EMAIL, role: "admin", clinicId })
    .returning({ id: users.id });
  actorId = user!.id;
});

beforeEach(clear);

afterAll(async () => {
  await clear();
  await db.delete(users).where(eq(users.email, EMAIL));
  await endPools();
});

describe("subir de plano", () => {
  it("libera na hora e muda o preço da próxima mensalidade", async () => {
    await seed("virgula");
    const asaas = fakeAsaas();
    expect(await change("ponto", asaas)).toEqual({
      ok: true,
      kind: "upgraded",
      on: DUE,
    });
    expect(await row()).toMatchObject({
      plan: "ponto",
      previousPlan: "virgula",
      planChangedOn: TODAY,
      pendingPlan: null,
      nextDueDate: DUE,
    });
    expect(await modules()).toEqual(planModules("ponto"));
    expect(asaas.calls).toEqual([
      {
        method: "PUT",
        path: "/subscriptions/sub_troca",
        body: { value: 69.9, updatePendingPayments: true },
      },
    ]);
    const logs = await audits();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ actorType: "admin", actorUserId: actorId });
  });

  it("limpa uma descida marcada", async () => {
    await seed("ponto", { pendingPlan: "virgula", planChangeOn: DUE });
    const asaas = fakeAsaas();
    expect(await change("ponto-final", asaas)).toMatchObject({
      kind: "upgraded",
    });
    expect(await row()).toMatchObject({
      plan: "ponto-final",
      pendingPlan: null,
      planChangeOn: null,
    });
    expect(asaas.puts()[0]!.body).toMatchObject({ value: 149.9 });
  });

  it("guarda o maior plano que deixou de valer no mês", async () => {
    await seed("virgula");
    await change("ponto");
    await change("ponto-final");
    expect(await row()).toMatchObject({ previousPlan: "ponto" });
  });

  it.each(["2033-02-03", "2032-06-03"])(
    "quem desceu em %s só volta a subir no vencimento, com o preço maior",
    async (planChangedOn) => {
      await seed("virgula", { previousPlan: "ponto-final", planChangedOn });
      const asaas = fakeAsaas();
      expect(await change("ponto", asaas)).toEqual({
        ok: true,
        kind: "scheduled",
        on: DUE,
      });
      expect(await row()).toMatchObject({
        plan: "virgula",
        pendingPlan: "ponto",
        planChangeOn: DUE,
        previousPlan: "ponto-final",
      });
      expect(await modules()).toEqual(planModules("virgula"));
      expect(asaas.puts()[0]!.body).toMatchObject({ value: 69.9 });

      expect(await applyDuePlanChanges(DUE)).toEqual({ applied: 1, failed: 0 });
      expect(await row()).toMatchObject({
        plan: "ponto",
        pendingPlan: null,
        previousPlan: "virgula",
      });
      expect(await modules()).toEqual(planModules("ponto"));
    },
  );
});

describe("descer de plano", () => {
  it("fica marcada para o vencimento, que já vem com o preço menor", async () => {
    await seed("ponto-final");
    const asaas = fakeAsaas();
    expect(await change("ponto", asaas)).toEqual({
      ok: true,
      kind: "scheduled",
      on: DUE,
    });
    expect(await row()).toMatchObject({
      plan: "ponto-final",
      pendingPlan: "ponto",
      planChangeOn: DUE,
      previousPlan: null,
    });
    expect(await modules()).toEqual(planModules("ponto-final"));
    expect(asaas.puts()[0]!.body).toMatchObject({ value: 69.9 });
  });

  it("pedir o plano atual desiste da descida e devolve o preço", async () => {
    await seed("ponto-final", { pendingPlan: "ponto", planChangeOn: DUE });
    const asaas = fakeAsaas();
    expect(await change("ponto-final", asaas)).toEqual({
      ok: true,
      kind: "kept",
      on: null,
    });
    expect(await row()).toMatchObject({
      plan: "ponto-final",
      pendingPlan: null,
      planChangeOn: null,
    });
    expect(asaas.puts()[0]!.body).toMatchObject({ value: 149.9 });
  });

  it("para o Vírgula exige uma só profissional ativa", async () => {
    await seed("ponto");
    await secondProfessional();
    const asaas = fakeAsaas();
    expect(await change("virgula", asaas)).toEqual({
      ok: false,
      reason: "team",
    });
    expect(asaas.calls).toEqual([]);
    expect((await row()).pendingPlan).toBeNull();
  });
});

describe("recusas e falhas", () => {
  it.each(["virgula", "ponto", "ponto-final"] as const)(
    "com a descida já paga adiantado, não troca para %s antes do dia",
    async (to) => {
      await seed("ponto-final", {
        pendingPlan: "ponto",
        planChangeOn: DUE,
        nextDueDate: "2033-04-01",
        paidThrough: "2033-04-01",
      });
      const before = await row();
      const asaas = fakeAsaas();
      expect(await change(to, asaas)).toEqual({
        ok: false,
        reason: "already_paid",
      });
      expect(asaas.calls).toEqual([]);
      expect(await row()).toEqual(before);
    },
  );

  it("esperando a Asaas, a clínica continua recebendo registros novos", async () => {
    await seed("virgula");
    const fetchImpl = (async () => {
      await db.transaction(async (tx) => {
        await tx.execute(sql`set local lock_timeout = '500ms'`);
        await tx
          .insert(professionals)
          .values({ clinicId, name: "Terceira Fictícia", isActive: false });
      });
      return Response.json({ id: "sub_troca" });
    }) as typeof fetch;
    expect(
      await changePlan(clinicId, "ponto", actorId, { today: TODAY, fetchImpl }),
    ).toMatchObject({ ok: true });
  });

  it.each([
    ["atrasada", { status: "overdue", overdueSince: "2033-02-01" }, TODAY],
    ["vencendo hoje", {}, DUE],
    ["cancelada", { status: "cancelled" }, TODAY],
  ] as const)("%s não troca de plano", async (_name, overrides, today) => {
    await seed("virgula", overrides);
    const asaas = fakeAsaas();
    expect(await change("ponto", asaas, today)).toEqual({
      ok: false,
      reason: "not_up_to_date",
    });
    expect(asaas.calls).toEqual([]);
  });

  it("sem assinatura, ou para o mesmo plano", async () => {
    expect(await change("ponto")).toEqual({
      ok: false,
      reason: "no_subscription",
    });
    await seed("ponto");
    expect(await change("ponto")).toEqual({ ok: false, reason: "same_plan" });
  });

  it("a Asaas falhando, nada muda", async () => {
    await seed("virgula");
    const before = await row();
    await expect(
      change("ponto", fakeAsaas({ failing: true })),
    ).rejects.toThrow();
    expect(await row()).toEqual(before);
    expect(await modules()).toEqual(planModules("virgula"));
    expect(await audits()).toEqual([]);
  });

  it("assinatura ainda não criada na Asaas: nasce com o preço do plano menor", async () => {
    await seed("ponto-final", { asaasSubscriptionId: null });
    const asaas = fakeAsaas();
    expect(await change("ponto", asaas)).toMatchObject({ kind: "scheduled" });
    expect(asaas.calls).toEqual([]);
    await ensureSubscription(clinicId, asaas.fetchImpl);
    expect(asaas.calls.find((call) => call.method === "POST")!.body).toEqual(
      expect.objectContaining({
        value: 69.9,
        description: "Zemana — plano Ponto",
      }),
    );
  });
});

describe("a descida no dia", () => {
  it("vale no dia marcado, uma vez só", async () => {
    await seed("ponto-final", { pendingPlan: "ponto", planChangeOn: DUE });
    expect(await applyDuePlanChanges("2033-02-28")).toEqual({
      applied: 0,
      failed: 0,
    });
    expect((await row()).plan).toBe("ponto-final");
    expect(await applyDuePlanChanges(DUE)).toEqual({ applied: 1, failed: 0 });
    expect(await row()).toMatchObject({
      plan: "ponto",
      pendingPlan: null,
      planChangeOn: null,
      previousPlan: "ponto-final",
      planChangedOn: DUE,
    });
    expect(await modules()).toEqual(planModules("ponto"));
    expect((await audits())[0]).toMatchObject({ actorType: "system" });
    expect(await applyDuePlanChanges(DUE)).toEqual({ applied: 0, failed: 0 });
  });

  it("vale mesmo com a mensalidade paga antes do vencimento", async () => {
    await seed("ponto", {
      pendingPlan: "virgula",
      planChangeOn: DUE,
      nextDueDate: "2033-04-01",
      paidThrough: "2033-04-01",
    });
    expect(await applyDuePlanChanges(DUE)).toMatchObject({ applied: 1 });
    expect((await row()).plan).toBe("virgula");
  });

  it("com duas ativas no dia, muda e ninguém é desativado", async () => {
    await seed("ponto", { pendingPlan: "virgula", planChangeOn: DUE });
    await secondProfessional();
    expect(await applyDuePlanChanges(DUE)).toMatchObject({ applied: 1 });
    expect(await activeCount()).toBe(2);
  });

  it("a rotina diária aplica", async () => {
    await seed("ponto", {
      pendingPlan: "virgula",
      planChangeOn: "2026-01-01",
    });
    vi.stubGlobal("fetch", fakeAsaas().fetchImpl);
    const saved = env.CRON_SECRET;
    (env as { CRON_SECRET?: string }).CRON_SECRET = CRON_SECRET;
    try {
      const response = await cron(
        new Request("http://localhost:3000/api/cron/assinaturas", {
          headers: { authorization: `Bearer ${CRON_SECRET}` },
        }),
      );
      expect(await response.json()).toMatchObject({ ok: true, planChanges: 1 });
    } finally {
      (env as { CRON_SECRET?: string }).CRON_SECRET = saved;
      vi.unstubAllGlobals();
    }
    expect((await row()).plan).toBe("virgula");
  });

  it("cancelar, ou a assinatura sumir da Asaas, limpa a descida", async () => {
    const cleared = {
      status: "cancelled",
      plan: "ponto",
      pendingPlan: null,
      planChangeOn: null,
    };
    await seed("ponto", { pendingPlan: "virgula", planChangeOn: DUE });
    await cancelZemanaSubscription(clinicId, fakeAsaas().fetchImpl);
    expect(await row()).toMatchObject(cleared);
    await clear();
    await seed("ponto", { pendingPlan: "virgula", planChangeOn: DUE });
    await handleZemanaSubscriptionGone("sub_troca");
    expect(await row()).toMatchObject(cleared);
  });

  it("uma descida já paga continua valendo depois de cancelar", async () => {
    const paid = {
      pendingPlan: "virgula",
      planChangeOn: DUE,
      nextDueDate: "2033-04-01",
      paidThrough: "2033-04-01",
    } as const;
    const kept = { status: "cancelled", pendingPlan: "virgula" };
    await seed("ponto", paid);
    await handleZemanaSubscriptionGone("sub_troca");
    expect(await row()).toMatchObject(kept);
    await clear();
    await seed("ponto", paid);
    await cancelZemanaSubscription(clinicId, fakeAsaas().fetchImpl);
    expect(await row()).toMatchObject(kept);
    expect(await applyDuePlanChanges(DUE)).toMatchObject({ applied: 1 });
    expect(await row()).toMatchObject({
      status: "cancelled",
      plan: "virgula",
      pendingPlan: null,
    });
    expect(await modules()).toEqual(planModules("virgula"));
  });
});
