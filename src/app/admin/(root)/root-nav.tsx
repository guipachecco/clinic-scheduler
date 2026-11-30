"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Icon, type IconName } from "@/components/icon";
import { cn } from "@/lib/utils";

// Sections of root's area, in the roxo-noite rail (a row that scrolls
// sideways on phones): the current one yellow with the Z's slanted edge.
const ITEMS: { href: Route; label: string; icon: IconName }[] = [
  { href: "/admin/visao-geral" as Route, label: "Visão geral", icon: "grid" },
  { href: "/admin/desempenho" as Route, label: "Desempenho", icon: "chart" },
  { href: "/admin/zemana" as Route, label: "Financeiro", icon: "wallet" },
  { href: "/admin/clinicas" as Route, label: "Clínicas", icon: "globe" },
  { href: "/admin/suporte" as Route, label: "Suporte", icon: "ticket" },
  { href: "/admin/avisos" as Route, label: "Avisos", icon: "megaphone" },
  { href: "/admin/recursos" as Route, label: "Recursos", icon: "box" },
  {
    href: "/admin/monitoramento" as Route,
    label: "Monitoramento",
    icon: "pulse",
  },
  { href: "/admin/mensagens" as Route, label: "Mensagens", icon: "chat" },
  { href: "/admin/registro" as Route, label: "Registro", icon: "list" },
  { href: "/admin/senhas" as Route, label: "Mudar senha", icon: "key" },
];

export function RootNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Administração geral"
      className="-mx-1 overflow-x-auto md:mx-0 md:overflow-visible print:hidden"
    >
      <ul className="flex w-max gap-1 p-1 md:w-auto md:flex-col">
        {ITEMS.map((item) => {
          const current =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-highlight/70",
                  current
                    ? "corte-active rounded-r-none bg-highlight font-bold text-highlight-foreground"
                    : "font-medium text-white/85 hover:bg-white/10 hover:text-white",
                )}
              >
                <Icon name={item.icon} className="size-5 shrink-0" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
