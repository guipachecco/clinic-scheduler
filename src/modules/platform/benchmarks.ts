import "server-only";

import { and, desc, eq, lte, sql } from "drizzle-orm";

import { inClinic, platformDb } from "@/db/client";
import {
  BENCHMARK_METRICS,
  type BenchmarkMetric,
  monthlyBenchmarks,
} from "@/db/schema";
import type { BusinessType } from "@/modules/business-type/vocabulary";

// The anonymous monthly medians of the "Resumo do mês" (design 2026-12-11).
// Months are "yyyy-mm"; the table keeps their first day.

const firstDay = (month: string) => `${month}-01`;

// Closes one month: replaces its rows with what platform_monthly_benchmarks()
// gives now, so running it again never duplicates.
export async function closeBenchmarkMonth(
  month: string,
): Promise<{ rows: number }> {
  const day = firstDay(month);
  return platformDb.transaction(async (tx) => {
    await tx.delete(monthlyBenchmarks).where(eq(monthlyBenchmarks.month, day));
    const result = await tx.execute(sql`
      insert into monthly_benchmarks (month, business_type, metric, median, clinics_count)
      select ${day}::date, business_type, metric, median, clinics_count
      from platform_monthly_benchmarks(${day}::date)
    `);
    return { rows: result.rowCount ?? 0 };
  });
}

export type Benchmarks = {
  month: string;
  values: Partial<Record<BenchmarkMetric, number>>;
};

// The latest closed month up to `upToMonth` with averages for this type, or
// null. The rows hold no clinic data, so any panel may read them.
export async function getBenchmarks(
  clinicId: string,
  businessType: BusinessType,
  upToMonth: string,
): Promise<Benchmarks | null> {
  return inClinic(clinicId, async (tx) => {
    const [latest] = await tx
      .select({ month: monthlyBenchmarks.month })
      .from(monthlyBenchmarks)
      .where(
        and(
          eq(monthlyBenchmarks.businessType, businessType),
          lte(monthlyBenchmarks.month, firstDay(upToMonth)),
        ),
      )
      .orderBy(desc(monthlyBenchmarks.month))
      .limit(1);
    if (!latest) return null;
    const rows = await tx
      .select({
        metric: monthlyBenchmarks.metric,
        median: monthlyBenchmarks.median,
      })
      .from(monthlyBenchmarks)
      .where(
        and(
          eq(monthlyBenchmarks.businessType, businessType),
          eq(monthlyBenchmarks.month, latest.month),
        ),
      );
    const values: Benchmarks["values"] = {};
    for (const row of rows) {
      if (BENCHMARK_METRICS.includes(row.metric)) {
        values[row.metric] = Number(row.median);
      }
    }
    return { month: latest.month.slice(0, 7), values };
  });
}
