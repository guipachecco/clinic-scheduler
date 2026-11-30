"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Icon } from "@/components/icon";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type SearchClinic = {
  id: string;
  name: string;
  slug: string;
  phone: string | null;
  email: string | null;
};

const PAGES: { label: string; href: string }[] = [
  { label: "Visão geral", href: "/admin/visao-geral" },
  { label: "Desempenho", href: "/admin/desempenho" },
  { label: "Financeiro", href: "/admin/zemana" },
  { label: "Clínicas", href: "/admin/clinicas" },
  { label: "Suporte (chamados)", href: "/admin/suporte" },
  { label: "Avisos", href: "/admin/avisos" },
  { label: "Recursos", href: "/admin/recursos" },
  { label: "Monitoramento", href: "/admin/monitoramento" },
  { label: "Mensagens", href: "/admin/mensagens" },
  { label: "Registro", href: "/admin/registro" },
  { label: "Mudar senha", href: "/admin/senhas" },
];

// Accents and case do not matter; phones match by digits only.
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const digits = (text: string) => text.replace(/\D/g, "");

type Result = { key: string; label: string; hint: string; href: string };

export function RootSearch({ clinics }: { clinics: SearchClinic[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo<Result[]>(() => {
    const q = fold(query.trim());
    const qDigits = digits(query);
    const clinicHits = clinics
      .filter((c) => {
        if (!q) return true;
        return (
          fold(c.name).includes(q) ||
          c.slug.includes(q) ||
          (c.email ? fold(c.email).includes(q) : false) ||
          (qDigits.length >= 4 && c.phone
            ? digits(c.phone).includes(qDigits)
            : false)
        );
      })
      .slice(0, 8)
      .map((c) => ({
        key: c.id,
        label: c.name,
        hint: [`/${c.slug}`, c.phone, c.email].filter(Boolean).join(" · "),
        href: `/admin/clinicas/${c.id}`,
      }));
    const pageHits = PAGES.filter((p) => !q || fold(p.label).includes(q)).map(
      (p) => ({ key: p.href, label: p.label, hint: "Tela", href: p.href }),
    );
    return [...clinicHits, ...pageHits];
  }, [clinics, query]);

  function go(result: Result | undefined) {
    if (!result) return;
    setOpen(false);
    setQuery("");
    router.push(result.href as Route);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-10 w-full items-center gap-2 rounded-lg border border-white/20 bg-white/5 px-3 text-sm text-white/85 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-[3px] focus-visible:ring-highlight/70"
      >
        <Icon name="search" className="size-4 shrink-0" />
        Buscar
        <kbd className="ml-auto hidden rounded border border-white/25 px-1.5 text-[11px] font-semibold md:inline">
          Ctrl K
        </kbd>
      </button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) setQuery("");
        }}
      >
        <DialogContent className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogTitle className="sr-only">Buscar</DialogTitle>
          <DialogDescription className="sr-only">
            Digite o nome da clínica, o endereço, o telefone, o e-mail ou o nome
            de uma tela.
          </DialogDescription>
          <div className="flex items-center gap-2 border-b px-4">
            <Icon
              name="search"
              className="size-5 shrink-0 text-muted-foreground"
            />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="busca-root-lista"
              aria-activedescendant={
                results[active] ? `busca-root-${active}` : undefined
              }
              aria-label="Buscar clínica ou tela"
              value={query}
              placeholder="Clínica, telefone, e-mail ou tela…"
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActive((i) => Math.min(i + 1, results.length - 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((i) => Math.max(i - 1, 0));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  go(results[active]);
                }
              }}
              className="h-14 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul
            id="busca-root-lista"
            role="listbox"
            aria-label="Resultados"
            className="max-h-[60vh] overflow-y-auto p-2"
          >
            {results.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                Nada encontrado.
              </li>
            ) : (
              results.map((result, i) => (
                <li
                  key={result.key}
                  id={`busca-root-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(result)}
                  className={cn(
                    "grid cursor-pointer gap-0.5 rounded-lg px-3 py-2.5",
                    i === active && "bg-primary/10",
                  )}
                >
                  <span className="text-sm font-semibold">{result.label}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {result.hint}
                  </span>
                </li>
              ))
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
