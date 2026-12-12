import { eq } from "drizzle-orm";
import { DateTime } from "luxon";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The ticket action refreshes its page; there is no Next.js request here.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { changeStatusAction } from "@/app/admin/(painel)/agenda/actions";
import { openTicketAction } from "@/app/admin/(painel)/chamados/actions";
import { createServiceAction } from "@/app/admin/(painel)/servicos/actions";
import { db, endPools } from "@/db/owner";
import {
  appointments,
  auditLogs,
  clinics,
  patients,
  serviceCategories,
  services,
  supportTickets,
  users,
  zemanaSubscriptions,
} from "@/db/schema";
import {
  cancelZemanaSubscription,
  getBilling,
  reactivateZemanaSubscription,
} from "@/modules/billing/panel";
import { ensureSubscription } from "@/modules/billing/subscriptions";
import type { PanelContext } from "@/modules/auth/session";
import { READ_ONLY_ERROR } from "@/modules/billing/rules";

import { otherClinic } from "../helpers/clinic";

// The panel goes read-only 7+ days after a missed monthly payment, except for
// what touches the end client. Root and clinics without a subscription row
// are never blocked. The actions run without a real session; the Zemana
// subscription already has its Asaas id, so nothing reaches Asaas.
const panel = vi.hoisted(() => ({ clinicId: "", userId: "", isRoot: false }));
vi.mock("@/modules/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth/session")>()),
  requireAdmin: async () => ({
    clinicId: panel.clinicId,
    user: { id: panel.userId },
    isRoot: panel.isRoot,
  }),
  getPanelContext: async () => ({
    clinicId: panel.clinicId,
    user: { id: panel.userId, name: "Admin" },
    isRoot: panel.isRoot,
  }),
}));

const SLUG = "clinica-so-leitura";
const EMAIL = "admin-so-leitura@example.com";
const HASH = "teste-so-leitura";

let categoryId: string;
let serviceId: string;
let patientId: string;

const today = () => DateTime.now().setZone("America/Sao_Paulo").startOf("day");

async function cleanup() {
  const [existing] = await db
    .select({ id: clinics.id })
    .from(clinics)
    .where(eq(clinics.slug, SLUG));
  await db
    .delete(zemanaSubscriptions)
    .where(eq(zemanaSubscriptions.cpfCnpjHash, HASH));
  if (!existing) return;
  const clinicId = existing.id;
  await db.delete(auditLogs).where(eq(auditLogs.clinicId, clinicId));
  await db.delete(supportTickets).where(eq(supportTickets.clinicId, clinicId));
  await db.delete(appointments).where(eq(appointments.clinicId, clinicId));
  await db.delete(users).where(eq(users.email, EMAIL));
  await db.delete(patients).where(eq(patients.clinicId, clinicId));
  await db.delete(services).where(eq(services.clinicId, clinicId));
  await db
    .delete(serviceCategories)
    .where(eq(serviceCategories.clinicId, clinicId));
}

const serviceForm = (name: string) => ({
  categoryId,
  name,
  description: "",
  durationMinutes: "30",
  bufferBeforeMinutes: "0",
  bufferAfterMinutes: "0",
  price: "50,00",
  priceDisplay: "fixed" as const,
  requiresApproval: false,
  onlineBookingEnabled: false,
  preparationInstructions: "",
  returnAfterDays: "",
  isActive: true,
  sortOrder: "0",
});

async function requested() {
  const start = today().plus({ days: 3, hours: 10 }).toJSDate();
  const end = today().plus({ days: 3, hours: 11 }).toJSDate();
  const [row] = await db
    .insert(appointments)
    .values({
      clinicId: panel.clinicId,
      patientId,
      serviceId,
      serviceName: "Serviço só leitura",
      serviceDurationMinutes: 60,
      startsAt: start,
      endsAt: end,
      occupiedFrom: start,
      occupiedUntil: end,
      status: "requested",
      source: "online",
    })
    .returning({ id: appointments.id });
  return row!.id;
}

beforeAll(async () => {
  await cleanup();
  panel.clinicId = await otherClinic(SLUG);
  const [category] = await db
    .insert(serviceCategories)
    .values({
      clinicId: panel.clinicId,
      name: "Categoria só leitura",
      slug: "categoria-so-leitura",
    })
    .returning({ id: serviceCategories.id });
  categoryId = category!.id;
  const [service] = await db
    .insert(services)
    .values({
      clinicId: panel.clinicId,
      categoryId,
      name: "Serviço só leitura",
      slug: "servico-so-leitura",
      durationMinutes: 60,
      priceCents: 5_000,
      priceDisplay: "fixed",
    })
    .returning({ id: services.id });
  serviceId = service!.id;
  const [patient] = await db
    .insert(patients)
    .values({
      clinicId: panel.clinicId,
      name: "Paciente Só Leitura Fictícia",
      nameNormalized: "paciente so leitura ficticia",
      phone: "+5511900004801",
    })
    .returning({ id: patients.id });
  patientId = patient!.id;
  const [user] = await db
    .insert(users)
    .values({
      name: "Admin",
      email: EMAIL,
      role: "admin",
      clinicId: panel.clinicId,
    })
    .returning({ id: users.id });
  panel.userId = user!.id;
  const since = today().minus({ days: 8 }).toISODate()!;
  await db.insert(zemanaSubscriptions).values({
    clinicId: panel.clinicId,
    plan: "ponto",
    asaasCustomerId: "cus_so_leitura",
    asaasSubscriptionId: "sub_so_leitura",
    status: "overdue",
    nextDueDate: since,
    overdueSince: since,
    cpfCnpjHash: HASH,
  });
});

afterAll(async () => {
  await cleanup();
  await endPools();
});

describe("panel read-only after 7 days late", () => {
  it("refuses creating a service", async () => {
    panel.isRoot = false;
    const result = await createServiceAction(serviceForm("Bloqueado"));
    expect(result).toMatchObject({ ok: false, formError: READ_ONLY_ERROR });
    const rows = await db
      .select({ id: services.id })
      .from(services)
      .where(eq(services.clinicId, panel.clinicId));
    expect(rows).toHaveLength(1);
  });

  it("still approves a booking request", async () => {
    panel.isRoot = false;
    const id = await requested();
    const result = await changeStatusAction({ id, to: "confirmed" });
    expect(result.ok).toBe(true);
    const [row] = await db
      .select({ status: appointments.status })
      .from(appointments)
      .where(eq(appointments.id, id));
    expect(row!.status).toBe("confirmed");
  });

  it("still opens a support ticket", async () => {
    panel.isRoot = false;
    const result = await openTicketAction({
      kind: "question",
      title: "Como pago a mensalidade?",
      description: "Meu painel ficou só para leitura, preciso de ajuda.",
      place: "",
    });
    expect(result).toEqual({ ok: true });
  });

  it("never blocks root on the same clinic", async () => {
    panel.isRoot = true;
    const result = await createServiceAction(serviceForm("Pelo root"));
    expect(result).toEqual({ ok: true });
  });

  it("never blocks a clinic without a subscription row", async () => {
    panel.isRoot = false;
    await db
      .delete(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.cpfCnpjHash, HASH));
    const result = await createServiceAction(serviceForm("Sem assinatura"));
    expect(result).toEqual({ ok: true });
  });
});

// Cancel and "Reativar" from the Assinatura tab, against a fake Asaas.
describe("cancel and reactivate", () => {
  const calls: string[] = [];
  let createFails = false;
  let delete404 = false;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  const fakeAsaas = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url.pathname}`);
    if (method === "DELETE") {
      return delete404
        ? json({ errors: [{ code: "not_found" }] }, 404)
        : json({ deleted: true });
    }
    if (method === "GET") {
      // The cancelled one is still listed, deleted: never adopted.
      return json({
        data: [{ id: "sub_so_leitura", status: "INACTIVE", deleted: true }],
      });
    }
    return createFails
      ? json({ errors: [{ code: "invalid_value" }] }, 400)
      : json({ id: "sub_so_leitura_nova" });
  }) as typeof fetch;

  const row = async () =>
    (
      await db
        .select()
        .from(zemanaSubscriptions)
        .where(eq(zemanaSubscriptions.cpfCnpjHash, HASH))
    )[0]!;

  beforeAll(async () => {
    await db.insert(zemanaSubscriptions).values({
      clinicId: panel.clinicId,
      plan: "ponto",
      asaasCustomerId: "cus_so_leitura",
      asaasSubscriptionId: "sub_so_leitura",
      status: "overdue",
      nextDueDate: today().minus({ days: 8 }).toISODate()!,
      overdueSince: today().minus({ days: 8 }).toISODate()!,
      cpfCnpjHash: HASH,
    });
  });

  it("cancels at Asaas and keeps the old id", async () => {
    expect(await cancelZemanaSubscription(panel.clinicId, fakeAsaas)).toBe(
      true,
    );
    expect(calls).toEqual(["DELETE /v3/subscriptions/sub_so_leitura"]);
    expect(await row()).toMatchObject({
      status: "cancelled",
      asaasSubscriptionId: "sub_so_leitura",
    });
    expect(await cancelZemanaSubscription(panel.clinicId, fakeAsaas)).toBe(
      false,
    );
  });

  it("stays cancelled when Asaas refuses the new subscription", async () => {
    createFails = true;
    expect(await reactivateZemanaSubscription(panel.clinicId, fakeAsaas)).toBe(
      false,
    );
    expect((await row()).status).toBe("cancelled");
  });

  it("reactivates with a new subscription due today", async () => {
    createFails = false;
    expect(await reactivateZemanaSubscription(panel.clinicId, fakeAsaas)).toBe(
      true,
    );
    expect(await row()).toMatchObject({
      status: "active",
      asaasSubscriptionId: "sub_so_leitura_nova",
      nextDueDate: today().toISODate(),
      overdueSince: null,
    });
  });

  it("reactivates without charging days already paid", async () => {
    const paidThrough = today().plus({ days: 10 }).toISODate()!;
    await db
      .update(zemanaSubscriptions)
      .set({ status: "cancelled", paidThrough })
      .where(eq(zemanaSubscriptions.cpfCnpjHash, HASH));
    expect(await reactivateZemanaSubscription(panel.clinicId, fakeAsaas)).toBe(
      true,
    );
    expect(await row()).toMatchObject({
      status: "active",
      nextDueDate: paidThrough,
    });
  });

  it("cancels when Asaas says the subscription is already gone (404)", async () => {
    delete404 = true;
    expect(await cancelZemanaSubscription(panel.clinicId, fakeAsaas)).toBe(
      true,
    );
    expect((await row()).status).toBe("cancelled");
  });

  it("never creates a subscription for a row cancelled before it had one", async () => {
    await db
      .update(zemanaSubscriptions)
      .set({
        status: "active",
        asaasSubscriptionId: null,
        nextDueDate: today().toISODate()!,
      })
      .where(eq(zemanaSubscriptions.cpfCnpjHash, HASH));
    calls.length = 0;
    expect(await cancelZemanaSubscription(panel.clinicId, fakeAsaas)).toBe(
      true,
    );
    await ensureSubscription(panel.clinicId, fakeAsaas);
    expect(calls.filter((c) => c.startsWith("POST"))).toEqual([]);
    expect(await row()).toMatchObject({
      status: "cancelled",
      asaasSubscriptionId: null,
    });
  });
});

// The panel never waits for Asaas: a missing subscription is created after
// the response, and the stage comes from the row as it is.
describe("billing stage while the Asaas subscription is missing", () => {
  it("answers without waiting for Asaas, which runs after", async () => {
    const since = today().minus({ days: 8 }).toISODate()!;
    await db
      .update(zemanaSubscriptions)
      .set({
        status: "overdue",
        asaasSubscriptionId: null,
        nextDueDate: since,
        overdueSince: since,
        paidThrough: null,
      })
      .where(eq(zemanaSubscriptions.cpfCnpjHash, HASH));
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", (async (
      _: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      await gate;
      const body =
        (init?.method ?? "GET") === "GET" ? { data: [] } : { id: "sub_depois" };
      return new Response(JSON.stringify(body), {
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch);
    try {
      const result = await Promise.race([
        getBilling({ clinicId: panel.clinicId, isRoot: false } as PanelContext),
        new Promise((resolve) => setTimeout(() => resolve("esperou"), 2000)),
      ]);
      expect(result).toMatchObject({ stage: "read_only" });
    } finally {
      release();
    }
    await vi.waitFor(
      async () => {
        const [row] = await db
          .select()
          .from(zemanaSubscriptions)
          .where(eq(zemanaSubscriptions.cpfCnpjHash, HASH));
        expect(row!.asaasSubscriptionId).toBe("sub_depois");
      },
      { timeout: 5000 },
    );
    vi.unstubAllGlobals();
  });
});
