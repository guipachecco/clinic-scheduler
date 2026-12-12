import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db, endPools } from "@/db/owner";
import {
  appointments,
  expenseCategories,
  expenses,
  installments,
  patients,
  paymentMethods,
  payments,
  quotes,
  receipts,
  saleItems,
  sales,
  serviceCategories,
  services,
} from "@/db/schema";
import { getMonthSummary } from "@/modules/finance/month-summary";
import { financeSummary } from "@/modules/finance/reports";

import { otherClinic } from "../helpers/clinic";

// The owner's "Resumo do mês" (design 2026-12-11) in May 2002, a month no
// other test uses, in a clinic of its own. Every record is fictitious.

const MAY = { month: "2002-05", from: "2002-05-01", to: "2002-06-01" };
const APRIL = { from: "2002-04-01", to: "2002-05-01" };
const at = (day: string) => new Date(`${day}T17:00:00Z`);

let clinicId: string;
let emptyClinicId: string;

beforeAll(async () => {
  clinicId = await otherClinic("resumo-do-mes-teste");
  emptyClinicId = await otherClinic("resumo-do-mes-vazio-teste");
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId, name: "Unhas", slug: "unhas-resumo" })
    .returning({ id: serviceCategories.id });
  const [gel, feet] = await db
    .insert(services)
    .values(
      [
        ["Unha em gel", "gel-resumo"],
        ["Pé e mão", "pe-mao-resumo"],
      ].map(([name, slug]) => ({
        clinicId,
        categoryId: category!.id,
        name: name!,
        slug: slug!,
        durationMinutes: 60,
        priceCents: 10000,
      })),
    )
    .returning({ id: services.id });
  const [method] = await db
    .insert(paymentMethods)
    .values({ clinicId, name: "Pix" })
    .returning({ id: paymentMethods.id });
  const [patient] = await db
    .insert(patients)
    .values({
      clinicId,
      name: "Cliente Resumo",
      nameNormalized: "cliente resumo",
      phone: "+5511900006601",
    })
    .returning({ id: patients.id });
  const visit = (day: string, status: "completed" | "no_show") => ({
    clinicId,
    patientId: patient!.id,
    serviceId: gel!.id,
    serviceName: "Unha em gel",
    serviceDurationMinutes: 60,
    startsAt: at(day),
    endsAt: new Date(at(day).getTime() + 3_600_000),
    occupiedFrom: at(day),
    occupiedUntil: new Date(at(day).getTime() + 3_600_000),
    status,
    source: "admin" as const,
  });
  const [done] = await db
    .insert(appointments)
    .values([visit("2002-05-03", "completed"), visit("2002-05-04", "no_show")])
    .returning({ id: appointments.id });

  // R$ 20 for the visit, R$ 5 with no visit.
  await db.insert(receipts).values([
    {
      clinicId,
      appointmentId: done!.id,
      patientId: patient!.id,
      description: "Unha em gel",
      amountCents: 2000,
      paymentMethodId: method!.id,
      receivedOn: "2002-05-03",
    },
    {
      clinicId,
      description: "Sinal avulso",
      amountCents: 500,
      paymentMethodId: method!.id,
      receivedOn: "2002-05-20",
    },
  ]);

  // A package of R$ 6 + R$ 4: R$ 10 paid in May, and R$ 5 paid in April
  // reversed in May.
  const [quote] = await db
    .insert(quotes)
    .values({
      clinicId,
      number: 1,
      patientId: patient!.id,
      validUntil: "2002-12-31",
    })
    .returning({ id: quotes.id });
  const [sale] = await db
    .insert(sales)
    .values({
      clinicId,
      quoteId: quote!.id,
      patientId: patient!.id,
      paymentPlan: "upfront",
      totalCents: 1000,
    })
    .returning({ id: sales.id });
  await db.insert(saleItems).values([
    {
      clinicId,
      saleId: sale!.id,
      serviceId: gel!.id,
      serviceName: "Gel no pacote",
      sessions: 1,
      totalCents: 600,
      sortOrder: 0,
    },
    {
      clinicId,
      saleId: sale!.id,
      serviceId: feet!.id,
      serviceName: "Pé e mão",
      sessions: 1,
      totalCents: 400,
      sortOrder: 1,
    },
  ]);
  const [installment] = await db
    .insert(installments)
    .values({ clinicId, saleId: sale!.id, number: 1, amountCents: 1500 })
    .returning({ id: installments.id });
  await db.insert(payments).values([
    {
      clinicId,
      installmentId: installment!.id,
      paidOn: "2002-05-10",
      amountCents: 1000,
      paymentMethodId: method!.id,
    },
    {
      clinicId,
      installmentId: installment!.id,
      paidOn: "2002-04-20",
      amountCents: 500,
      paymentMethodId: method!.id,
      reversedAt: at("2002-05-12"),
      reversalReason: "Pagamento em duplicidade",
    },
  ]);

  const [material] = await db
    .insert(expenseCategories)
    .values({ clinicId, name: "Material" })
    .returning({ id: expenseCategories.id });
  await db.insert(expenses).values({
    clinicId,
    spentOn: "2002-05-15",
    amountCents: 300,
    categoryId: material!.id,
    paymentMethodId: method!.id,
  });
});

afterAll(endPools);

describe("getMonthSummary", () => {
  it("agrees with the Caixa on money in and out", async () => {
    const summary = await getMonthSummary(clinicId, MAY, APRIL);
    const caixa = await financeSummary(clinicId, {
      today: "2002-05-31",
      month: MAY,
    });
    expect(summary.inCents).toBe(caixa.receivedMonthCents);
    expect(summary.inCents).toBe(3000);
    expect(summary.outCents).toBe(caixa.spentMonthCents);
    expect(summary.balanceCents).toBe(2700);
    expect(summary.byMethod).toEqual([{ methodName: "Pix", pct: 100 }]);
  });

  it("tells where each cent came from, reversals off the same line", async () => {
    const summary = await getMonthSummary(clinicId, MAY, APRIL);
    expect(summary.incomeLines).toEqual([
      { label: "Unha em gel", cents: 2000, pct: 67 },
      { label: "Outros recebimentos", cents: 500, pct: 17 },
      { label: "Gel no pacote", cents: 300, pct: 10 },
      { label: "Pé e mão", cents: 200, pct: 6 },
    ]);
    expect(summary.expenseLines).toEqual([{ label: "Material", cents: 300 }]);
  });

  it("compares with last month and counts the visits", async () => {
    const summary = await getMonthSummary(clinicId, MAY, APRIL);
    // April had R$ 5 in.
    expect(summary.changeVsPrevPct).toBe(500);
    expect(summary.rates).toEqual({
      appointments: 2,
      avgTicketCents: 3000,
      noShowRate: 0.5,
      returnRate: 0,
    });
    expect(summary.remindersSent).toBe(0);
    expect(summary.depositCents).toBe(0);
  });

  it("gives an empty month without breaking", async () => {
    const summary = await getMonthSummary(emptyClinicId, MAY, APRIL);
    expect(summary).toMatchObject({
      inCents: 0,
      outCents: 0,
      changeVsPrevPct: null,
      incomeLines: [],
      expenseLines: [],
      byMethod: [],
      rates: {
        appointments: 0,
        avgTicketCents: null,
        noShowRate: null,
        returnRate: null,
      },
    });
  });
});
