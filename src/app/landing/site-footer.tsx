import Link from "next/link";

import { LEGAL_CONTACT_URL } from "@/app/(zemana)/contact";

import { FooterMess } from "./footer-mess";

const linkClass =
  "inline-flex min-h-11 items-center font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-white";

const COLUMNS: {
  title: string;
  links: { label: string; href: string; external?: boolean }[];
}[] = [
  {
    title: "Produto",
    links: [
      { label: "Como funciona", href: "/#como-funciona" },
      { label: "Planos", href: "/#landing-pricing" },
      { label: "Entrar no painel", href: "/admin/entrar" },
    ],
  },
  {
    title: "Para quem",
    links: [
      "Estética e unhas",
      "Barbearia",
      "Fisioterapia",
      "Aulas e personal",
    ].map((label) => ({ label, href: "/clinicas" })),
  },
  {
    title: "Para clientes",
    links: [
      { label: "Buscar clínicas", href: "/clinicas" },
      { label: "Meus horários", href: "/minhas-clinicas" },
      { label: "Entrar na conta", href: "/entrar" },
    ],
  },
  {
    title: "Fale com a gente",
    links: [
      { label: "WhatsApp", href: LEGAL_CONTACT_URL, external: true },
      {
        label: "@zemanagenda",
        href: "https://instagram.com/zemanagenda",
        external: true,
      },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative isolate overflow-hidden bg-[#2a0081] text-white dark:bg-[#120a2e]">
      <div className="mx-auto w-full max-w-6xl px-4 pt-16 sm:px-6 lg:pt-24">
        <FooterMess />

        <div className="grid grid-cols-2 gap-x-6 gap-y-8 pt-11 pb-8 text-sm lg:grid-cols-4">
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h3 className="mb-2 text-xs font-bold tracking-widest text-white/75 uppercase">
                {column.title}
              </h3>
              <ul>
                {column.links.map((link) => (
                  <li key={link.label}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href as "/"} className={linkClass}>
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="flex flex-col gap-1 border-t border-white/20 py-4 text-xs text-white/75 sm:flex-row sm:items-center sm:justify-between">
          {/* Legal name + CNPJ: Meta Business verification checks the site for them. */}
          <p>
            © 2026 Zemana · 70.329.136 GUILHERME MARTINS PACHECO · CNPJ
            70.329.136/0001-25
          </p>
          <div className="flex flex-wrap items-center gap-x-4">
            <Link href="/privacidade" className={`${linkClass} underline`}>
              Privacidade
            </Link>
            <Link href="/termos" className={`${linkClass} underline`}>
              Termos de uso
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
