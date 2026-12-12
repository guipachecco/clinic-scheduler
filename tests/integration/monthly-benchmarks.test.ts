import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { inClinic, platformDb } from "@/db/client";
import { findPgError } from "@/db/errors";
import { db, endPools } from "@/db/owner";
import {
  appointments,
  clinics,
  monthlyBenchmarks,
  patients,
  paymentMethods,
  receipts,
  serviceCategories,
  services,
} from "@/db/schema";
import {
  closeBenchmarkMonth,
  getBenchmarks,
} from "@/modules/platform/benchmarks";

import { otherClinic } from "../helpers/clinic";

// Migration 0053: the anonymous monthly medians of the "Resumo do mês". Five
// fictitious manicures in March 2001, a month no other test uses.

const MONTH = "2001-03";
// 14:00 in São Paulo.
const at = (day: string) => new Date(`${day}T17:00:00Z`);

const ids: string[] = [];

async function seedClinic(n: number, noShows: number) {
  const clinicId = await otherClinic(`manicure-media-${n}-teste`);
  await db
    .update(clinics)
    .set({ businessType: "nail_salon", inBenchmarks: true, isActive: true })
    .where(eq(clinics.id, clinicId));
  const [category] = await db
    .insert(serviceCategories)
    .values({ clinicId, name: "Unhas", slug: `unhas-${n}` })
    .returning({ id: serviceCategories.id });
  const [service] = await db
    .insert(services)
    .values({
      clinicId,
      categoryId: category!.id,
      name: "Unha em gel",
      slug: `gel-${n}`,
      durationMinutes: 60,
      priceCents: 10000,
    })
    .returning({ id: services.id });
  const [method] = await db
    .insert(paymentMethods)
    .values({ clinicId, name: "Pix" })
    .returning({ id: paymentMethods.id });
  const people = await db
    .insert(patients)
    .values(
      ["Antiga", "Nova"].map((name, i) => ({
        clinicId,
        name: `${name} ${n}`,
        nameNormalized: `${name.toLowerCase()} ${n}`,
        phone: `+5511900005${n}${i}0`,
      })),
    )
    .returning({ id: patients.id });
  const [old, fresh] = people as [{ id: string }, { id: string }];
  const visit = (
    patientId: string,
    day: string,
    status: "completed" | "no_show",
  ) => {
    const startsAt = at(day);
    const endsAt = new Date(startsAt.getTime() + 3_600_000);
    return {
      clinicId,
      patientId,
      serviceId: service!.id,
      serviceName: "Unha em gel",
      serviceDurationMinutes: 60,
      startsAt,
      endsAt,
      occupiedFrom: startsAt,
      occupiedUntil: endsAt,
      status,
      source: "admin" as const,
    };
  };
  // February: the old client was already here.
  const rows = [visit(old.id, "2001-02-10", "completed")];
  for (let i = 0; i < 10; i += 1) {
    const day = `2001-03-${String(i + 1).padStart(2, "0")}`;
    rows.push(
      visit(
        i < 5 ? old.id : fresh.id,
        day,
        i < noShows ? "no_show" : "completed",
      ),
    );
  }
  await db.insert(appointments).values(rows);
  await db.insert(receipts).values({
    clinicId,
    description: "Atendimentos de março",
    amountCents: 100000,
    paymentMethodId: method!.id,
    receivedOn: "2001-03-20",
  });
  ids.push(clinicId);
}

beforeAll(async () => {
  await db
    .delete(monthlyBenchmarks)
    .where(eq(monthlyBenchmarks.month, `${MONTH}-01`));
  for (let n = 1; n <= 4; n += 1) await seedClinic(n, 0);
  await seedClinic(5, 3);
});

afterAll(async () => {
  await db
    .delete(monthlyBenchmarks)
    .where(eq(monthlyBenchmarks.month, `${MONTH}-01`));
  await db
    .update(clinics)
    .set({ isActive: false })
    .where(inArray(clinics.id, ids));
  await endPools();
});

async function medians() {
  const result = await platformDb.execute<{
    business_type: string;
    metric: string;
    median: string;
    clinics_count: number;
  }>(sql`select * from platform_monthly_benchmarks(${`${MONTH}-01`}::date)`);
  return Object.fromEntries(
    result.rows
      .filter((r) => r.business_type === "nail_salon")
      .map((r) => [r.metric, [Number(r.median), r.clinics_count]]),
  );
}

describe("platform_monthly_benchmarks", () => {
  it("gives the medians of five clinics and nothing of any one", async () => {
    expect(await medians()).toEqual({
      no_show_rate: [0, 5],
      return_rate: [0.5, 5],
      avg_ticket_cents: [10000, 5],
    });
  });

  it("gives nothing for a type with fewer than five clinics", async () => {
    await db
      .update(clinics)
      .set({ inBenchmarks: false })
      .where(eq(clinics.id, ids[0]!));
    try {
      expect(await medians()).toEqual({});
    } finally {
      await db
        .update(clinics)
        .set({ inBenchmarks: true })
        .where(eq(clinics.id, ids[0]!));
    }
  });

  it("leaves the average ticket out without the finance module", async () => {
    await db
      .update(clinics)
      .set({ modules: sql`array_remove(modules, 'finance')` })
      .where(eq(clinics.id, ids[1]!));
    try {
      const result = await medians();
      expect(result.avg_ticket_cents).toBeUndefined();
      expect(result.no_show_rate).toEqual([0, 5]);
    } finally {
      await db
        .update(clinics)
        .set({ modules: sql`array_append(modules, 'finance')` })
        .where(eq(clinics.id, ids[1]!));
    }
  });

  it("is not callable by the panel", async () => {
    const error = await inClinic(ids[0]!, (tx) =>
      tx.execute(sql`select * from platform_monthly_benchmarks('2001-03-01')`),
    ).catch((e: unknown) => e);
    expect(findPgError(error)?.code).toBe("42501");
  });
});

describe("closeBenchmarkMonth and getBenchmarks", () => {
  it("writes the month once, however often it runs", async () => {
    expect(await closeBenchmarkMonth(MONTH)).toEqual({
      rows: expect.any(Number),
    });
    await closeBenchmarkMonth(MONTH);
    const rows = await db
      .select()
      .from(monthlyBenchmarks)
      .where(eq(monthlyBenchmarks.month, `${MONTH}-01`));
    expect(
      rows
        .filter((r) => r.businessType === "nail_salon")
        .map((r) => r.metric)
        .sort(),
    ).toEqual(["avg_ticket_cents", "no_show_rate", "return_rate"]);
  });

  it("gives the panel the last closed month up to the one asked", async () => {
    await closeBenchmarkMonth(MONTH);
    expect(await getBenchmarks(ids[0]!, "nail_salon", "2001-05")).toEqual({
      month: MONTH,
      values: { no_show_rate: 0, return_rate: 0.5, avg_ticket_cents: 10000 },
    });
    expect(await getBenchmarks(ids[0]!, "nail_salon", "2001-02")).toBeNull();
    expect(await getBenchmarks(ids[0]!, "other", "2001-05")).toBeNull();
  });

  it("lets the panel read but never write the averages", async () => {
    const error = await inClinic(ids[0]!, (tx) =>
      tx.insert(monthlyBenchmarks).values({
        month: "2001-04-01",
        businessType: "nail_salon",
        metric: "return_rate",
        median: 1,
        clinicsCount: 5,
      }),
    ).catch((e: unknown) => e);
    expect(findPgError(error)?.code).toBe("42501");
  });
});

describe("GET /api/cron/resumo", () => {
  it("refuses a call without the cron secret", async () => {
    const { GET } = await import("@/app/api/cron/resumo/route");
    const response = await GET(
      new Request("http://localhost/api/cron/resumo?month=2001-03"),
    );
    expect(response.status).toBe(401);
  });
});
