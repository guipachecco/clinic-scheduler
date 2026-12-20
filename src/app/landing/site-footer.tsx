import Image from "next/image";
import Link from "next/link";

import { LEGAL_CONTACT_URL } from "@/app/(zemana)/contact";
import { BrandImage } from "@/components/brand-image";
import { Button } from "@/components/ui/button";
import { ZTitle } from "@/components/z-title";

const linkClass =
  "inline-flex min-h-11 items-center font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

// The notices are examples of the product, so they are hidden from readers.
const PHOTOS = [
  {
    name: "unhas",
    alt: "Manicure atendendo",
    label: "Unhas",
    dot: "bg-[#1fa855]",
    title: "14:00 · Manicure",
    note: "confirmado",
  },
  {
    name: "barbearia",
    alt: "Barbeiro atendendo",
    label: "Barbearia",
    dot: "bg-z-roxo",
    title: "09:30 · Corte",
    note: "novo pelo link",
  },
  {
    name: "estetica",
    alt: "Massagem em clínica de estética",
    label: "Estética",
    dot: "bg-z-amarelo",
    title: "Lembrete enviado",
    note: "no WhatsApp",
  },
  {
    name: "aulas",
    alt: "Profissional de saúde anotando no notebook, com estetoscópio na mesa",
    label: "Saúde",
    dot: "bg-[#1fa855]",
    title: "Pacote 4 de 10",
    note: "em dia",
  },
  {
    name: "personal",
    alt: "Personal treinando um aluno",
    label: "Personal",
    dot: "bg-z-roxo",
    title: "R$ 120 recebido",
    note: "no caixa",
  },
];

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
      { label: "Entrar com Google", href: "/entrar" },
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
    <footer className="bg-card text-foreground">
      <div className="mx-auto w-full max-w-6xl px-4 pt-14 sm:px-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <ZTitle
            as="h2"
            className="max-w-xl text-4xl leading-[0.95] sm:text-5xl"
          >
            Feito para quem atende com hora marcada
          </ZTitle>
          <Button asChild size="lg" className="w-fit">
            <Link href="/comecar">Começar por R$ 5</Link>
          </Button>
        </div>

        <div className="mt-8 flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-2 md:grid md:grid-cols-5 md:overflow-visible md:pb-0">
          {PHOTOS.map((photo) => (
            <div
              key={photo.name}
              className="relative h-64 w-44 shrink-0 snap-start overflow-hidden rounded-3xl md:w-auto md:odd:mt-0 md:even:mt-[30px]"
            >
              <Image
                src={`/landing/rodape/${photo.name}.jpg`}
                alt={photo.alt}
                fill
                sizes="(min-width: 768px) 20vw, 176px"
                className="object-cover"
              />
              <div aria-hidden="true">
                <span className="absolute top-3 left-3 rounded-full bg-z-noite/70 px-2.5 py-1 text-xs font-bold text-white">
                  {photo.label}
                </span>
                <div className="absolute inset-x-2.5 bottom-2.5 flex items-center gap-2 rounded-2xl bg-white px-3 py-2 text-xs text-z-noite shadow-lg">
                  <i className={`size-2 shrink-0 rounded-full ${photo.dot}`} />
                  <div>
                    <b>{photo.title}</b>
                    <br />
                    {photo.note}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-8 pt-11 pb-8 text-sm lg:grid-cols-[1.4fr_1fr_1fr_1fr_1.2fr]">
          <div className="col-span-2 grid content-start gap-3 lg:col-span-1">
            <BrandImage kind="horizontal" size={140} />
            <p className="text-muted-foreground">Ponto final na sua bagunça.</p>
          </div>
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h3 className="mb-2 text-xs font-bold tracking-widest text-muted-foreground uppercase">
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

        <div className="flex flex-col gap-1 border-t border-border py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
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
            {/* CC BY 4.0: o autor dos ícones 3D pede crédito. */}
            <p>
              Ícones 3D:{" "}
              <a
                href="https://3dicons.co"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                3dicons.co
              </a>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
