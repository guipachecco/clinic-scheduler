import Link from "next/link";

import { BrandImage } from "@/components/brand-image";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTheme } from "@/lib/theme-server";
import { countRequestedFrom } from "@/modules/appointments/appointments";
import { moduleActive, requireAdmin } from "@/modules/auth/session";
import { initialsFor } from "@/modules/branding/palettes";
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
  const [theme, pendingRequests] = await Promise.all([
    getTheme(),
    countRequestedFrom(session.clinicId, new Date()),
  ]);
  const initial = session.user.name.trim().charAt(0).toUpperCase();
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
      : []),
    { href: "/admin/expediente", label: "Expediente", icon: "clock" },
    { href: "/admin/equipe", label: "Equipe", icon: "team" },
    // Optional module: off, it leaves the menu (the routes answer 404).
    ...(moduleActive(session, "finance")
      ? [
          {
            href: "/admin/financeiro",
            label: "Financeiro",
            icon: "money",
          } as const,
        ]
      : []),
    { href: "/admin/pagina", label: "Minha página", icon: "page" },
  ];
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
