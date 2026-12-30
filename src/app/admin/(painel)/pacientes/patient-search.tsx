"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { Avatar, clientPhotoSrc } from "@/components/avatar";
import { FormError } from "@/components/form-message";
import { Icon } from "@/components/icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatStoredPhone } from "@/modules/patients/fields";
import type {
  PatientCursor,
  PatientListItem,
} from "@/modules/patients/patients";

import { DateBlock } from "../date-block";

import { searchPatientsAction } from "./actions";
import { visitAgo } from "./format";

type Props = {
  initialItems: PatientListItem[];
  initialNext?: PatientCursor;
  // How this business calls her ("paciente", "cliente").
  person: string;
  // The "Retornos" list, only with the clinical module.
  returns: boolean;
};

// The term travels in a Server Action POST body, never in the URL.
export function PatientSearch({
  initialItems,
  initialNext,
  person,
  returns,
}: Props) {
  const [term, setTerm] = useState("");
  const [searchedTerm, setSearchedTerm] = useState("");
  const [items, setItems] = useState(initialItems);
  const [next, setNext] = useState(initialNext);
  const [includeAnonymized, setIncludeAnonymized] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(input: {
    term: string;
    after?: PatientCursor;
    includeAnonymized: boolean;
  }) {
    setPending(true);
    setError(null);
    let result;
    try {
      result = await searchPatientsAction(input);
    } catch {
      setError("Não foi possível buscar. Tente novamente.");
      return null;
    } finally {
      setPending(false);
    }
    if (result.error) {
      setError(result.error);
      return null;
    }
    return result;
  }

  async function onSearch(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = term.trim();
    const result = await run({ term: trimmed, includeAnonymized });
    if (!result) return;
    setSearchedTerm(trimmed);
    setItems(result.items);
    setNext(result.next);
  }

  async function onLoadMore() {
    if (!next) return;
    const result = await run({
      term: searchedTerm,
      after: next,
      includeAnonymized,
    });
    if (!result) return;
    setItems((current) => [...current, ...result.items]);
    setNext(result.next);
  }

  async function onToggleAnonymized(checked: boolean) {
    setIncludeAnonymized(checked);
    const trimmed = term.trim();
    const result = await run({ term: trimmed, includeAnonymized: checked });
    if (!result) {
      setIncludeAnonymized(!checked);
      return;
    }
    setSearchedTerm(trimmed);
    setItems(result.items);
    setNext(result.next);
  }

  return (
    <div className="grid gap-4">
      <form onSubmit={onSearch} className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Label htmlFor="patient-search" className="sr-only">
            Buscar {person}
          </Label>
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id="patient-search"
            type="search"
            className="pl-11"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            maxLength={100}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Nome, telefone ou CPF"
          />
        </div>
        {/* On a phone it only takes room once there is something to search. */}
        <Button
          type="submit"
          variant="outline"
          disabled={pending}
          className={cn(
            "max-sm:px-4",
            term.trim() === searchedTerm && "max-sm:hidden",
          )}
        >
          Buscar
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="gap-1.5 bg-card px-4"
            >
              Filtrar
              <Icon name="chevronRight" className="size-4 rotate-90" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="min-w-56 rounded-xl p-1.5"
          >
            <DropdownMenuItem asChild className="min-h-11 rounded-lg pl-8">
              <Link href="/admin/pacientes/aniversariantes">
                Aniversariantes
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="min-h-11 rounded-lg pl-8">
              <Link href="/admin/pacientes/sumidas">Sumidas</Link>
            </DropdownMenuItem>
            {returns ? (
              <DropdownMenuItem asChild className="min-h-11 rounded-lg pl-8">
                <Link href="/admin/pacientes/retornos">Retornos</Link>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              className="min-h-11 rounded-lg"
              checked={includeAnonymized}
              disabled={pending}
              onCheckedChange={(checked) => void onToggleAnonymized(checked)}
            >
              Mostrar anonimizados
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </form>

      <FormError message={error} />

      {items.length === 0 ? (
        <p role="status" className="text-muted-foreground">
          {searchedTerm === ""
            ? `Nenhum ${person} cadastrado ainda`
            : `Nenhum ${person} encontrado`}
        </p>
      ) : (
        <ul className="grid gap-2.5 md:grid-cols-2 md:gap-3 lg:grid-cols-3">
          {items.map((patient) => (
            <li key={patient.id}>
              <Link
                href={`/admin/pacientes/${patient.id}` as Route}
                className="flex h-full min-h-20 items-center gap-3 rounded-2xl border bg-card p-3.5 transition-colors outline-none hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <Avatar
                  name={patient.name}
                  seed={patient.id}
                  src={patient.photoId ? clientPhotoSrc(patient.photoId) : null}
                  muted={Boolean(patient.anonymizedAt)}
                  className="size-12 text-base"
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="font-heading leading-snug font-bold break-words">
                    {patient.name}
                    {patient.nickname ? (
                      <span className="font-sans font-normal text-muted-foreground">
                        {" "}
                        ({patient.nickname})
                      </span>
                    ) : null}
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {patient.anonymizedAt ? (
                      "Anonimizado"
                    ) : patient.phone ? (
                      formatStoredPhone(patient.phone)
                    ) : (
                      <Badge variant="secondary">sem telefone</Badge>
                    )}
                  </span>
                </span>
                {patient.nextAt ? (
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    Vem <DateBlock date={patient.nextAt} />
                  </span>
                ) : patient.lastAt ? (
                  <span className="shrink-0 text-right text-xs leading-snug text-muted-foreground">
                    Veio{" "}
                    <span className="block font-semibold text-foreground">
                      {visitAgo(patient.lastAt)}
                    </span>
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {next ? (
        <Button
          type="button"
          variant="outline"
          onClick={onLoadMore}
          disabled={pending}
          className="sm:w-fit"
        >
          {pending ? "Carregando..." : "Carregar mais"}
        </Button>
      ) : null}
    </div>
  );
}
