"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { FieldError, FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { openTicketAction, type TicketResult } from "./actions";

const ERROR = "Não foi possível enviar. Tente novamente.";

const KINDS = [
  ["bug", "Algo errado"],
  ["question", "Dúvida"],
  ["idea", "Sugestão"],
] as const;

export function TicketForm() {
  const router = useRouter();
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("bug");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [place, setPlace] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setSent(false);
    let result: TicketResult;
    try {
      result = await openTicketAction({ kind, title, description, place });
    } catch {
      result = { ok: false, formError: ERROR };
    }
    setSaving(false);
    if (result.ok) {
      setTitle("");
      setDescription("");
      setPlace("");
      setErrors({});
      setFormError(null);
      setSent(true);
      router.refresh();
      return;
    }
    setErrors(result.fieldErrors ?? {});
    setFormError(result.formError ?? "Confira os campos destacados.");
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <div
        role="radiogroup"
        aria-label="Tipo do chamado"
        className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1 sm:max-w-md"
      >
        {KINDS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={kind === value}
            onClick={() => setKind(value)}
            className={cn(
              "h-10 rounded-full text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
              kind === value
                ? "bg-primary text-primary-foreground"
                : "text-foreground/75 hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-1">
        <Label htmlFor="chamado-titulo">O que aconteceu?</Label>
        <Input
          id="chamado-titulo"
          value={title}
          placeholder="Ex.: o horário das 14h não aparece na agenda"
          aria-invalid={Boolean(errors.title)}
          aria-describedby="chamado-titulo-erro"
          onChange={(event) => setTitle(event.target.value)}
        />
        <FieldError id="chamado-titulo-erro" message={errors.title} />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="chamado-descricao">Conte os detalhes</Label>
        <Textarea
          id="chamado-descricao"
          rows={5}
          value={description}
          placeholder="O que você fez, o que esperava e o que apareceu. Não precisa colocar dados de pacientes."
          aria-invalid={Boolean(errors.description)}
          aria-describedby="chamado-descricao-erro"
          onChange={(event) => setDescription(event.target.value)}
        />
        <FieldError id="chamado-descricao-erro" message={errors.description} />
      </div>
      <div className="grid gap-1 sm:max-w-sm">
        <Label htmlFor="chamado-local">Em qual tela? (opcional)</Label>
        <Input
          id="chamado-local"
          value={place}
          placeholder="Agenda, Financeiro, Minha página…"
          aria-invalid={Boolean(errors.place)}
          aria-describedby="chamado-local-erro"
          onChange={(event) => setPlace(event.target.value)}
        />
        <FieldError id="chamado-local-erro" message={errors.place} />
      </div>
      <FormError message={formError} />
      {sent ? (
        <p role="status" className="text-sm font-semibold text-[#13774a]">
          Chamado enviado. A resposta aparece aqui embaixo.
        </p>
      ) : null}
      <Button type="submit" disabled={saving} className="w-fit">
        {saving ? "Enviando…" : "Abrir chamado"}
      </Button>
    </form>
  );
}
