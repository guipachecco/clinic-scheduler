import type { Route } from "next";
import Link from "next/link";

import { Icon } from "@/components/icon";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { asaasEnabled } from "@/modules/asaas/accounts";
import { requireAdmin, salesActive } from "@/modules/auth/session";
import { getBilling } from "@/modules/billing/panel";
import { MERCADO_PAGO_VISIBLE } from "@/modules/mercado-pago/visible";
import { formatCents } from "@/modules/services/fields";

// Display helpers shared by the financial pages. Server only.

export const money = (cents: number) => formatCents(cents);

// Signed amounts for the cash report: "+ R$ 10,00" / "− R$ 10,00".
export const signedMoney = (cents: number) =>
  `${cents < 0 ? "−" : "+"} ${formatCents(Math.abs(cents))}`;

// "2026-11-04" -> "04/11/2026"
export function formatDay(date: string | null): string {
  if (!date) return "—";
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

const TABS = [
  { href: "/admin/financeiro", label: "Resumo" },
  { href: "/admin/financeiro/caixa", label: "Caixa" },
  { href: "/admin/financeiro/receber", label: "A receber" },
  { href: "/admin/financeiro/orcamentos", label: "Orçamentos" },
  { href: "/admin/financeiro/despesas", label: "Despesas" },
  { href: "/admin/financeiro/mercado-pago", label: "Mercado Pago" },
  { href: "/admin/financeiro/sinal-pix", label: "Sinal por Pix" },
] as const;

// Off with the sales module: creating quotes and the lists built on them.
const SALES_TABS: readonly string[] = [
  "/admin/financeiro/orcamentos",
  "/admin/financeiro/receber",
];

export async function FinanceTabs({
  current,
}: {
  current: (typeof TABS)[number]["href"];
}) {
  const ctx = await requireAdmin();
  const salesOn = salesActive(ctx);
  const locked = !salesOn && (await getBilling(ctx)).row !== null;
  return (
    <nav aria-label="Financeiro" className="-mx-1 overflow-x-auto">
      <ul className="flex gap-1 p-1">
        {TABS.filter(
          (tab) =>
            (salesOn || !SALES_TABS.includes(tab.href)) &&
            (MERCADO_PAGO_VISIBLE ||
              tab.href !== "/admin/financeiro/mercado-pago") &&
            (asaasEnabled() || tab.href !== "/admin/financeiro/sinal-pix"),
        ).map((tab) => (
          <li key={tab.href} className="shrink-0">
            <Link
              href={tab.href as Route}
              aria-current={tab.href === current ? "page" : undefined}
              className={cn(
                "inline-flex h-10 items-center rounded-lg px-2 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-sm",
                tab.href === current
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-muted/70",
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
        {locked ? (
          <li className="shrink-0">
            <Link
              href={"/admin/assinatura?plano=ponto-final#planos" as Route}
              className="inline-flex h-10 items-center rounded-lg border border-dashed px-3 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              Orçamentos e pacotes · Plano Ponto Final
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

const STATE_STYLES = {
  paid: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  partial:
    "bg-amber-100 text-amber-950 dark:bg-amber-900/40 dark:text-amber-100",
  open: "bg-muted text-foreground",
  overdue: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100",
  cancelled: "bg-muted text-muted-foreground line-through",
} as const;

export const STATE_LABELS = {
  paid: "Paga",
  partial: "Paga em parte",
  open: "Em aberto",
  overdue: "Atrasada",
  cancelled: "Cancelada",
} as const;

export function StateBadge({ state }: { state: keyof typeof STATE_STYLES }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold",
        STATE_STYLES[state],
      )}
    >
      {STATE_LABELS[state]}
    </span>
  );
}

export function PageTitle({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return <PageHeader title={title}>{children}</PageHeader>;
}

// The figure a screen is about: the month's result, with what makes it up.
export function MoneyHero({
  label,
  value,
  details,
  children,
}: {
  label: string;
  value: string;
  details: { label: string; value: string }[];
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "corte-hero grid gap-6 rounded-3xl p-5 md:p-7",
        children && "lg:grid-cols-2 lg:gap-10",
      )}
    >
      <div className="grid content-between gap-6">
        <div className="grid gap-2">
          <p className="font-semibold text-white/75">{label}</p>
          <p className="font-heading text-5xl leading-none font-extrabold tracking-tight text-highlight [font-stretch:78%] tabular-nums md:text-6xl">
            {value}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          {details.map((detail) => (
            <div key={detail.label}>
              <dt className="text-sm text-white/75">{detail.label}</dt>
              <dd className="font-heading text-lg font-bold tabular-nums">
                {detail.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {children}
    </div>
  );
}

// One line of money. With an `action` the line opens to show it, so reversing
// or cancelling is never one stray tap away.
export function EntryRow({
  title,
  subtitle,
  amount,
  tone = "default",
  action,
}: {
  title: React.ReactNode;
  subtitle: string;
  amount: string;
  tone?: "default" | "out" | "cancelled";
  action?: React.ReactNode;
}) {
  const line = (
    <>
      <span className="grid min-w-0 flex-1">
        <span
          className={cn(
            "font-medium break-words",
            tone === "cancelled" && "text-muted-foreground line-through",
          )}
        >
          {title}
        </span>
        <span className="text-sm break-words text-muted-foreground">
          {subtitle}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 font-semibold tabular-nums",
          tone === "out" && "text-destructive",
          tone === "cancelled" && "text-muted-foreground line-through",
        )}
      >
        {amount}
      </span>
    </>
  );
  const lineClass = "flex min-h-14 items-center gap-3 py-2";
  if (!action) return <div className={cn(lineClass, "pr-8")}>{line}</div>;
  return (
    <details className="group/row">
      <summary
        className={cn(
          lineClass,
          "cursor-pointer list-none rounded-lg outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden",
        )}
      >
        {line}
        <Icon
          name="chevronRight"
          className="size-5 shrink-0 text-muted-foreground transition-transform group-open/row:rotate-90"
        />
      </summary>
      <div className="flex justify-end pb-3">{action}</div>
    </details>
  );
}

// "‹ Janeiro de 2027 ›". No way forward from `lastMonth`.
export function MonthNav({
  path,
  month,
  lastMonth,
}: {
  path: string;
  month: ReturnType<typeof monthRange>;
  lastMonth?: string;
}) {
  const arrow =
    "inline-flex size-11 items-center justify-center rounded-lg outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-5";
  return (
    <nav
      aria-label="Mês"
      className="flex w-full items-center justify-between rounded-xl border bg-card sm:w-72"
    >
      <Link
        href={`${path}?mes=${month.prev}` as Route}
        aria-label="Mês anterior"
        className={arrow}
      >
        <Icon name="chevronRight" className="rotate-180" />
      </Link>
      <p className="font-semibold first-letter:uppercase">{month.label}</p>
      {month.month === lastMonth ? (
        <span className="size-11" />
      ) : (
        <Link
          href={`${path}?mes=${month.next}` as Route}
          aria-label="Próximo mês"
          className={arrow}
        >
          <Icon name="chevronRight" />
        </Link>
      )}
    </nav>
  );
}

// Quotes and the sales they became: one tab, two lists.
export function QuotesOrSales({ current }: { current: "quotes" | "sales" }) {
  return (
    <nav
      aria-label="Orçamentos e vendas"
      className="flex w-full rounded-xl bg-muted p-1 sm:w-72"
    >
      {(
        [
          ["quotes", "/admin/financeiro/orcamentos", "Orçamentos"],
          ["sales", "/admin/financeiro/vendas", "Vendas"],
        ] as const
      ).map(([key, href, label]) => (
        <Link
          key={key}
          href={href}
          aria-current={key === current ? "page" : undefined}
          className="inline-flex h-10 flex-1 items-center justify-center rounded-lg text-sm font-semibold text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-sm"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

// Noon, so the calendar leaf shows the same day in the clinic's zone.
export const dayDate = (date: string) => new Date(`${date}T12:00:00-03:00`);

// Month boundaries for a "YYYY-MM" string (or the month of `today`).
export function monthRange(month: string | undefined, today: string) {
  const valid =
    month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : today.slice(0, 7);
  const [y, m] = valid.split("-").map(Number) as [number, number];
  const next =
    m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const prev =
    m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  return {
    month: valid,
    from: `${valid}-01`,
    to: `${next}-01`,
    next,
    prev,
    label: new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("pt-BR", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }),
  };
}
