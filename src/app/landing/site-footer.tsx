import Link from "next/link";

import { BrandImage } from "@/components/brand-image";

const linkClass =
  "inline-flex min-h-11 items-center font-semibold text-white underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#f5c700]";

// Step 7: the roxo-noite footer with the client sign-in.
export function SiteFooter() {
  return (
    <footer className="bg-[#14033a] text-white">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pt-14 pb-10 sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div className="grid gap-3">
          <BrandImage kind="horizontal" size={140} onBrand />
          <p className="max-w-xs text-sm text-white/70">
            Agenda online para profissionais de beleza e saúde.
          </p>
          {/* Legal name + CNPJ: Meta Business verification checks the site for them. */}
          <p className="text-xs text-white/55">
            70.329.136 GUILHERME MARTINS PACHECO · CNPJ 70.329.136/0001-25
          </p>
        </div>
        <nav aria-label="Acesso" className="grid gap-1 sm:justify-items-end">
          <Link href="/entrar" className={linkClass}>
            Sou cliente, quero entrar
          </Link>
          <Link href="/admin/entrar" className={linkClass}>
            É profissional? Entre no painel
          </Link>
          <span className="flex gap-4 text-sm">
            <Link
              href="/privacidade"
              className="inline-flex min-h-11 items-center text-white/65 underline underline-offset-4"
            >
              Privacidade
            </Link>
            <Link
              href="/termos"
              className="inline-flex min-h-11 items-center text-white/65 underline underline-offset-4"
            >
              Termos de uso
            </Link>
          </span>
        </nav>
      </div>
    </footer>
  );
}
