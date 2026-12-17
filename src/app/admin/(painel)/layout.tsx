import { DateTime } from "luxon";
import type { Route } from "next";
import Link from "next/link";

import { BrandImage } from "@/components/brand-image";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTheme } from "@/lib/theme-server";
import { countRequestedFrom } from "@/modules/appointments/appointments";
import { moduleActive, requireAdmin } from "@/modules/auth/session";
import { getBilling } from "@/modules/billing/panel";
import { lowestPlanWith } from "@/modules/billing/plan-modules";
import { planName } from "@/modules/billing/subscriptions";
import { initialsFor } from "@/modules/branding/palettes";
import type { ClinicModule } from "@/modules/clinics/modules";
import { listActiveAnnouncements } from "@/modules/platform/announcements";
import { vocabulary } from "@/modules/business-type/vocabulary";

import { MobileNav } from "./mobile-nav";
import { PanelNav, type NavItem } from "./panel-nav";
import { SignOutButton } from "./sign-out-button";

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAdmin();
  const today = DateTime.now().setZone("America/Sao_Paulo").toISODate()!;
  const [theme, pendingRequests, notices, billing] = await Promise.all([
    getTheme(),
    countRequestedFrom(session.clinicId, new Date()),
    // A notice must never take the panel down.
    listActiveAnnouncements(today).catch(() => []),
    // Never throws (a failure counts as "ok"); root always gets "ok".
    getBilling(session),
  ]);
  const initial = session.user.name.trim().charAt(0).toUpperCase();
  // Off and in a larger plan: shown with that plan's name, linking to
  // Assinatura. Only for clinics that pay Zemana through the panel.
  const lockedItem = (
    key: ClinicModule,
    item: Pick<NavItem, "label" | "icon">,
  ): NavItem[] => {
    const plan = billing.row ? lowestPlanWith(key) : null;
    return plan
      ? [
          {
            ...item,
            href: `/admin/assinatura?plano=${plan}#planos` as Route,
            lockedLabel: `Plano ${planName(plan)}`,
          },
        ]
      : [];
  };
  const navItems: NavItem[] = [
    { href: "/admin", label: "Início", icon: "home" },
    {
      href: "/admin/agenda",
      label: "Agenda",
      icon: "calendar",
      badge: pendingRequests,
      badgeLabel: "aguardando confirmação",
    },
    {
      href: "/admin/pacientes",
      label: vocabulary(session.clinic.businessType).People,
      icon: "person",
    },
    { href: "/admin/servicos", label: "Serviços", icon: "services" },
    ...(moduleActive(session, "products")
      ? [
          {
            href: "/admin/produtos",
            label: "Produtos",
            icon: "box",
          } as const,
        ]
      : lockedItem("products", { label: "Produtos", icon: "box" })),
    { href: "/admin/expediente", label: "Expediente", icon: "clock" },
    { href: "/admin/equipe", label: "Equipe", icon: "team" },
    // Optional module: off, its routes answer 404.
    ...(moduleActive(session, "finance")
      ? [
          {
            href: "/admin/financeiro",
            label: "Financeiro",
            icon: "money",
          } as const,
        ]
      : lockedItem("finance", { label: "Financeiro", icon: "money" })),
    { href: "/admin/pagina", label: "Minha página", icon: "page" },
    // Only clinics that signed up alone pay Zemana through the panel.
    ...(billing.row
      ? [
          {
            href: "/admin/assinatura",
            label: "Assinatura",
            icon: "card",
          } as const,
        ]
      : []),
    { href: "/admin/chamados", label: "Chamados", icon: "help" },
  ];
  const billingBanner = billingBannerFor(billing, today);
  const switchClinic = session.isRoot ? (
    <Link
      href="/admin/clinicas"
      className="text-xs font-medium underline underline-offset-2 max-md:-my-2 max-md:inline-flex max-md:min-h-11 max-md:items-center"
    >
      Trocar de clínica
    </Link>
  ) : null;

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      {/* Phone: compact top bar; the sections live in the bottom bar. */}
      <header className="corte-bar sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-2.5 text-white md:hidden">
        <div className="flex min-w-0 items-center gap-3">
          <BrandImage kind="symbol" size={32} onBrand />
          <p className="min-w-0 text-sm font-semibold break-words">
            {session.clinic.name}
          </p>
        </div>
        {switchClinic}
      </header>
      {/* Corte Z rail: roxo-noite in both themes, crossed by the Z diagonal. */}
      <aside className="corte-rail hidden px-4 py-6 md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:items-stretch md:gap-y-5">
        <svg
          aria-hidden="true"
          viewBox="-10 -10 120 120"
          className="corte-rail-z"
        >
          <defs>
            <mask
              id="corte-rail-mask"
              maskUnits="userSpaceOnUse"
              x="-20"
              y="-20"
              width="140"
              height="140"
            >
              <path
                d="M28 0H72C87.5 0 100 12.5 100 28V72C100 87.5 87.5 100 72 100H28C12.5 100 0 87.5 0 72V28C0 12.5 12.5 0 28 0Z"
                fill="#fff"
              />
              <path d="M-10 31H58L17 69H-10Z M110 69H42L83 31H110Z" />
            </mask>
          </defs>
          <path
            d="M28 0H72C87.5 0 100 12.5 100 28V72C100 87.5 87.5 100 72 100H28C12.5 100 0 87.5 0 72V28C0 12.5 12.5 0 28 0Z"
            fill="#f5c700"
            stroke="#14033a"
            strokeWidth="3"
            mask="url(#corte-rail-mask)"
          />
          <circle cx="87" cy="55" r="8" fill="#ffd3f0" />
        </svg>
        <div className="px-2">
          <BrandImage kind="horizontal" size={150} onBrand />
        </div>
        <div className="grid min-w-0 gap-1.5 rounded-xl border border-white/15 bg-white/5 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-highlight text-xs font-bold text-highlight-foreground"
            >
              {initialsFor(session.clinic.name)}
            </span>
            <p className="min-w-0 text-sm leading-tight font-semibold break-words">
              {session.clinic.name}
            </p>
          </div>
          {switchClinic}
        </div>
        <div className="w-full min-w-0 [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/0.25)_transparent] md:min-h-0 md:w-auto md:overflow-y-auto">
          <PanelNav items={navItems} />
        </div>
        <div className="flex min-w-0 items-center gap-3 border-t border-white/15 pt-4 md:mt-auto md:flex-col md:items-stretch">
          <div className="flex min-w-0 items-center gap-2.5 px-1">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-accent font-bold text-brand-accent-foreground"
            >
              {initial}
            </span>
            <span className="min-w-0 text-sm leading-tight font-semibold break-words">
              {session.user.name}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle
              initialTheme={theme}
              className="border-white/25 bg-transparent text-white hover:bg-white/10 focus-visible:ring-highlight focus-visible:ring-offset-0"
            />
            <SignOutButton className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white focus-visible:border-white/25 focus-visible:ring-highlight focus-visible:ring-offset-0" />
          </div>
        </div>
      </aside>
      {/* A page marked data-layout="wide" (the agenda) gets more room. */}
      <main className="mx-auto w-full max-w-5xl min-w-0 flex-1 bg-background px-4 pt-6 pb-32 has-[[data-layout=wide]]:max-w-[96rem] md:px-8 md:py-8">
        {billingBanner}
        {notices.length > 0 ? (
          <ul aria-label="Avisos da Zemana" className="mb-5 grid gap-2">
            {notices.map((notice) => (
              <li
                key={notice.id}
                className={
                  notice.tone === "warning"
                    ? "flex gap-3 rounded-2xl border border-[#e5a100]/40 bg-highlight/20 px-4 py-3 text-sm"
                    : "flex gap-3 rounded-2xl border border-primary/20 bg-primary/8 px-4 py-3 text-sm"
                }
              >
                <span
                  aria-hidden="true"
                  className={
                    notice.tone === "warning"
                      ? "mt-1.5 size-2.5 shrink-0 rounded-full bg-[#e5a100]"
                      : "mt-1.5 size-2.5 shrink-0 rounded-full bg-primary"
                  }
                />
                <p className="min-w-0 break-words">
                  <b>{notice.title}</b> {notice.body}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
        {children}
      </main>
      <MobileNav
        items={navItems.slice(0, 3)}
        moreItems={navItems.slice(3)}
        agendaBadge={pendingRequests}
        theme={theme}
      />
    </div>
  );
}

// The monthly payment of a clinic that signed up alone: a note on the due
// day (and the two after), then a bar fixed on top; from 7 days late the
// panel is read-only. Nothing for root nor for clinics without a row.
function billingBannerFor(
  { stage, row }: Awaited<ReturnType<typeof getBilling>>,
  today: string,
) {
  if (stage === "ok" || !row) return null;
  const cancelled = row.status === "cancelled";
  const pay = (
    <Link
      href="/admin/assinatura"
      className="font-bold underline underline-offset-2"
    >
      {cancelled ? "Reativar" : "Pagar"}
    </Link>
  );
  if (stage === "due") {
    const since = row.overdueSince ?? row.nextDueDate;
    return (
      <p
        role="status"
        className="mb-5 flex flex-wrap gap-x-3 rounded-2xl border border-[#e5a100]/40 bg-highlight/20 px-4 py-3 text-sm"
      >
        {since === today
          ? "Sua mensalidade vence hoje."
          : "Sua mensalidade venceu."}{" "}
        {pay}
      </p>
    );
  }
  const readOnly = stage === "read_only";
  return (
    <p
      role={readOnly ? "alert" : "status"}
      className={
        "sticky top-[3.25rem] z-20 mb-5 flex flex-wrap gap-x-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-md md:top-2 " +
        (readOnly
          ? "bg-destructive text-white"
          : "bg-highlight text-highlight-foreground")
      }
    >
      {readOnly
        ? cancelled
          ? "Sua assinatura foi cancelada. O painel está só para leitura."
          : "Seu painel está só para leitura até a mensalidade ser paga."
        : "Sua mensalidade está atrasada. Com 7 dias de atraso o painel fica só para leitura."}{" "}
      {pay}
    </p>
  );
}
