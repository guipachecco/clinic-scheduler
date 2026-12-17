import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import {
  approveQuoteAction,
  duplicateQuoteAction,
  quoteStatusAction,
  receivePaymentAction,
  reviseSaleAction,
  saveQuoteAction,
  scheduleSessionsAction,
} from "@/app/admin/(painel)/financeiro/actions";
import { changePlanAction } from "@/app/admin/(painel)/assinatura/actions";
import { inClinic } from "@/db/client";
import { db, endPools } from "@/db/owner";
import {
  appointments,
  auditLogs,
  clinics,
  installments,
  patients,
  payments,
  paymentMethods,
  quoteItems,
  quotes,
  saleItems,
  sales,
  serviceCategories,
  services,
  users,
  zemanaSubscriptions,
} from "@/db/schema";
import { createDepositSale } from "@/modules/asaas/deposit-sale";
import { READ_ONLY_ERROR } from "@/modules/billing/rules";
import { MODULE_OFF_ERROR } from "@/modules/clinics/modules";
import { listReceivables } from "@/modules/finance/reports";
import { listPaymentMethods } from "@/modules/finance/sales";

import { otherClinic } from "../helpers/clinic";

// What a plan without the sales module refuses, and what it must keep: the
// money of a sale that already exists (the Pix deposit makes one). The
// actions run without a real session. Every record is fictitious.
const panel = vi.hoisted(() => ({
  clinicId: "",
  userId: "",
  modules: [] as string[],
}));
vi.mock("@/modules/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth/session")>()),
  requireAdmin: async () => ({
    clinicId: panel.clinicId,
    clinic: { modules: panel.modules },
    user: { id: panel.userId },
    isRoot: false,
  }),
}));

const SLUG = "clinica-limites-plano";
const EMAIL = "admin-limites-plano@example.com";
const ID = "00000000-0000-4000-8000-0000000000aa";
const STARTS_AT = new Date("2033-03-10T13:00:00Z");

let saleId: string;

async function cleanup() {
  const [existing] = await db
    .select({ id: clinics.id })
    .from(clinics)
    .where(eq(clinics.slug, SLUG));
  if (!existing) return;
  for (const table of [
    zemanaSubscriptions,
    auditLogs,
    payments,
    installments,
    saleItems,
    sales,
    quoteItems,
    quotes,
    paymentMethods,
    appointments,
    patients,
    services,
    serviceCategories,
  ]) {
    await db.delete(table).where(eq(table.clinicId, existing.id));
  }
  await db.delete(users).where(eq(users.email, EMAIL));
}

beforeAll(async () => {
  await cleanup();
  const clinicId = await otherClinic(SLUG);
  panel.clinicId = clinicId;
  panel.modules = ["finance"];
  const [user] = await db
    .insert(users)
    .values({ name: "Admin Fictícia", email: EMAIL, role: "admin", clinicId })
    .returning({ id: users.id });
  panel.userId = user!.id;
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId, name: "Categoria", slug: "categoria-limites" })
    .returning({ id: serviceCategories.id });
  const [service] = await db
    .insert(services)
    .values({
      clinicId,
      categoryId: category!.id,
      name: "Serviço com sinal",
      slug: "servico-limites",
      durationMinutes: 60,
      priceCents: 10_000,
    })
    .returning({ id: services.id });
  const [patient] = await db
    .insert(patients)
    .values({
      clinicId,
      name: "Cliente Fictícia",
      nameNormalized: "cliente ficticia",
      phone: "+5547999990011",
    })
    .returning({ id: patients.id });
  const endsAt = new Date(STARTS_AT.getTime() + 3_600_000);
  const [appointment] = await db
    .insert(appointments)
    .values({
      clinicId,
      patientId: patient!.id,
      serviceId: service!.id,
      serviceName: "Serviço com sinal",
      serviceDurationMinutes: 60,
      startsAt: STARTS_AT,
      endsAt,
      occupiedFrom: STARTS_AT,
      occupiedUntil: endsAt,
      status: "confirmed",
      source: "online",
    })
    .returning({ id: appointments.id });
  ({ saleId } = await inClinic(clinicId, (tx) =>
    createDepositSale(tx, {
      clinicId,
      appointmentId: appointment!.id,
      patientId: patient!.id,
      serviceId: service!.id,
      serviceName: "Serviço com sinal",
      priceCents: 10_000,
      depositCents: 1_500,
      startsAt: STARTS_AT,
      paidOn: "2033-03-01",
    }),
  ));
});

afterAll(async () => {
  await cleanup();
  await endPools();
});

describe("plano sem orçamentos e pacotes", () => {
  it.each([
    ["salvar", () => saveQuoteAction(null, {} as never)],
    ["mudar a situação", () => quoteStatusAction(ID, "sent")],
    ["duplicar", () => duplicateQuoteAction(ID)],
    ["aprovar", () => approveQuoteAction(ID, {} as never)],
    ["revisar a venda", () => reviseSaleAction(ID, {} as never)],
    ["agendar sessões", () => scheduleSessionsAction({} as never)],
  ])("recusa %s", async (_name, act) => {
    expect(await act()).toEqual({ ok: false, formError: MODULE_OFF_ERROR });
  });

  it("recebe o restante de um sinal já pago", async () => {
    const { clinicId } = panel;
    const mine = async () =>
      (await listReceivables(clinicId, "2033-03-02")).filter(
        (item) => item.saleId === saleId,
      );
    const [rest] = await mine();
    expect(rest).toMatchObject({ outstandingCents: 8_500 });
    const [method] = await listPaymentMethods(clinicId);
    expect(
      await receivePaymentAction({
        installmentId: rest!.installmentId,
        paidOn: "2033-03-10",
        amount: "85,00",
        paymentMethodId: method!.id,
        notes: "",
      }),
    ).toMatchObject({ ok: true });
    expect(await mine()).toEqual([]);
  });

  it("com vendas ligadas e sem Financeiro, também recusa", async () => {
    panel.modules = ["sales"];
    expect(await duplicateQuoteAction(ID)).toEqual({
      ok: false,
      formError: MODULE_OFF_ERROR,
    });
    panel.modules = ["finance"];
  });
});

describe("changePlanAction", () => {
  const seed = (values: Partial<typeof zemanaSubscriptions.$inferInsert>) =>
    db.insert(zemanaSubscriptions).values({
      clinicId: panel.clinicId,
      plan: "virgula",
      asaasCustomerId: "cus_limites",
      asaasSubscriptionId: "sub_limites",
      nextDueDate: "2099-03-01",
      paidThrough: "2099-03-01",
      cpfCnpjHash: "hash-ficticio-limites-plano",
      ...values,
    });
  const answerWith = (status: number) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ id: "sub_limites" }, { status })),
    );
  afterEach(async () => {
    vi.unstubAllGlobals();
    await db
      .delete(zemanaSubscriptions)
      .where(eq(zemanaSubscriptions.clinicId, panel.clinicId));
  });

  it("recusa um plano desconhecido", async () => {
    await seed({});
    expect((await changePlanAction("gratis")).ok).toBe(false);
  });

  it("recusa com o painel só para leitura", async () => {
    await seed({ status: "overdue", overdueSince: "2026-01-01" });
    expect(await changePlanAction("ponto")).toEqual({
      ok: false,
      formError: READ_ONLY_ERROR,
    });
  });

  it("explica por que não trocou", async () => {
    await seed({});
    expect(await changePlanAction("virgula")).toEqual({
      ok: false,
      formError: "Este já é o seu plano.",
    });
    answerWith(500);
    expect(await changePlanAction("ponto")).toEqual({
      ok: false,
      formError:
        "Não foi possível trocar de plano agora. Tente de novo em instantes.",
    });
  });

  it("troca", async () => {
    await seed({});
    answerWith(200);
    expect(await changePlanAction("ponto")).toEqual({ ok: true });
  });
});
