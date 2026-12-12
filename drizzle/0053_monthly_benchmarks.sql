CREATE TABLE "monthly_benchmarks" (
	"month" date NOT NULL,
	"business_type" "business_type" NOT NULL,
	"metric" text NOT NULL,
	"median" numeric NOT NULL,
	"clinics_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monthly_benchmarks_month_business_type_metric_pk" PRIMARY KEY("month","business_type","metric"),
	CONSTRAINT "monthly_benchmarks_metric_check" CHECK ("monthly_benchmarks"."metric" in ('avg_ticket_cents', 'no_show_rate', 'return_rate')),
	CONSTRAINT "monthly_benchmarks_count_check" CHECK ("monthly_benchmarks"."clinics_count" >= 5)
);
--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "in_benchmarks" boolean DEFAULT true NOT NULL;--> statement-breakpoint

-- Test accounts stay out of the averages; root switches the others.
UPDATE "clinics" SET "in_benchmarks" = false WHERE "slug" = 'teste';--> statement-breakpoint

-- The averages hold no clinic id and no single clinic's value, so every panel
-- may read every row. Only app_platform writes them (/api/cron/resumo).
ALTER TABLE "monthly_benchmarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT ON monthly_benchmarks TO app_panel;--> statement-breakpoint
CREATE POLICY monthly_benchmarks_panel ON monthly_benchmarks FOR SELECT TO app_panel USING (true);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON monthly_benchmarks TO app_platform;--> statement-breakpoint
CREATE POLICY monthly_benchmarks_platform ON monthly_benchmarks FOR ALL TO app_platform USING (true) WITH CHECK (true);--> statement-breakpoint

-- The medians of one month (p_month, any day of it; São Paulo time), per
-- business type. app_platform has no grant on appointments or money, so this
-- runs as the owner, like platform_clinic_usage() of 0040, and returns only
-- medians of 5 or more clinics: never a row of one clinic.
-- A clinic counts with 10+ completed or no-show appointments in the month,
-- active, in_benchmarks, and not of type 'other'. "Entrou" is the same sum as
-- listCash (src/modules/finance/reports.ts): payments and receipts by their
-- date, minus reversals by the day they were made. The average ticket only
-- counts clinics with the finance module and money in.
CREATE FUNCTION platform_monthly_benchmarks(p_month date)
RETURNS TABLE (
  business_type business_type,
  metric text,
  median numeric,
  clinics_count integer
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH m AS (
    SELECT date_trunc('month', p_month)::date AS d0,
           (date_trunc('month', p_month) + interval '1 month')::date AS d1
  ),
  bounds AS (
    SELECT d0, d1,
           d0::timestamp AT TIME ZONE 'America/Sao_Paulo' AS t0,
           d1::timestamp AT TIME ZONE 'America/Sao_Paulo' AS t1
    FROM m
  ),
  visits AS (
    SELECT a.clinic_id,
      count(*) FILTER (WHERE a.status = 'completed')::int AS completed,
      count(*) FILTER (WHERE a.status = 'no_show')::int AS no_show
    FROM appointments a, bounds b
    WHERE a.starts_at >= b.t0 AND a.starts_at < b.t1
      AND a.status IN ('completed', 'no_show')
    GROUP BY a.clinic_id
  ),
  eligible AS (
    SELECT c.id, c.business_type, c.modules, v.completed, v.no_show
    FROM clinics c JOIN visits v ON v.clinic_id = c.id
    WHERE c.is_active AND c.in_benchmarks AND c.business_type <> 'other'
      AND v.completed + v.no_show >= 10
  ),
  money_in AS (
    SELECT e.id,
      coalesce((SELECT sum(p.amount_cents) FROM payments p
        WHERE p.clinic_id = e.id AND p.paid_on >= b.d0 AND p.paid_on < b.d1), 0)
      - coalesce((SELECT sum(p.amount_cents) FROM payments p
        WHERE p.clinic_id = e.id AND p.reversed_at >= b.t0 AND p.reversed_at < b.t1), 0)
      + coalesce((SELECT sum(r.amount_cents) FROM receipts r
        WHERE r.clinic_id = e.id AND r.received_on >= b.d0 AND r.received_on < b.d1), 0)
      - coalesce((SELECT sum(r.amount_cents) FROM receipts r
        WHERE r.clinic_id = e.id AND r.reversed_at >= b.t0 AND r.reversed_at < b.t1), 0)
      AS cents
    FROM eligible e, bounds b
  ),
  returning_share AS (
    SELECT e.id,
      avg(CASE WHEN EXISTS (
        SELECT 1 FROM appointments prev
        WHERE prev.clinic_id = e.id AND prev.patient_id = seen.patient_id
          AND prev.status = 'completed' AND prev.starts_at < b.t0
      ) THEN 1.0 ELSE 0.0 END) AS share
    FROM eligible e, bounds b,
      LATERAL (
        SELECT DISTINCT a.patient_id FROM appointments a
        WHERE a.clinic_id = e.id AND a.status = 'completed'
          AND a.starts_at >= b.t0 AND a.starts_at < b.t1
      ) seen
    GROUP BY e.id
  ),
  per_clinic AS (
    SELECT e.business_type, 'no_show_rate'::text AS metric,
           e.no_show::numeric / (e.completed + e.no_show) AS value
    FROM eligible e
    UNION ALL
    SELECT e.business_type, 'return_rate', r.share
    FROM eligible e JOIN returning_share r ON r.id = e.id
    UNION ALL
    SELECT e.business_type, 'avg_ticket_cents',
           round(mi.cents::numeric / e.completed)
    FROM eligible e JOIN money_in mi ON mi.id = e.id
    WHERE 'finance' = ANY(e.modules) AND mi.cents > 0 AND e.completed > 0
  )
  SELECT pc.business_type, pc.metric,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY pc.value)::numeric,
         count(*)::int
  FROM per_clinic pc
  GROUP BY pc.business_type, pc.metric
  HAVING count(*) >= 5
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_monthly_benchmarks(date) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION platform_monthly_benchmarks(date) TO app_platform;
