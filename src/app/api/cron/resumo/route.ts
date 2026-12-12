import { timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { previousMonth } from "@/modules/finance/month-summary-rules";
import { closeBenchmarkMonth } from "@/modules/platform/benchmarks";
import { todayLocal } from "@/modules/schedule/time";

// Closes the anonymous averages of the "Resumo do mês": on the 1st by the
// Vercel cron (vercel.json), for the month before. ?month=yyyy-mm closes
// another past month. Called with "Authorization: Bearer <CRON_SECRET>"; any
// other call is refused. Answers only how many rows it wrote.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "no-store" };

function authorized(header: string | null): boolean {
  const secret = env.CRON_SECRET;
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) {
    return Response.json({ ok: false }, { status: 401, headers: NO_STORE });
  }
  const asked = new URL(request.url).searchParams.get("month");
  const lastMonth = previousMonth(todayLocal());
  // Only a closed month: never the current one or a future one.
  const month =
    asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= lastMonth
      ? asked
      : lastMonth;
  try {
    const run = await closeBenchmarkMonth(month);
    logger.info("monthly benchmarks closed", { month, ...run });
    return Response.json({ ok: true, month, ...run }, { headers: NO_STORE });
  } catch (error) {
    logger.error("monthly benchmarks: run failed", { error });
    return Response.json({ ok: false }, { status: 500, headers: NO_STORE });
  }
}
