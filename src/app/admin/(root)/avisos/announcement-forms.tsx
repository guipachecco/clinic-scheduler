"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { askConfirm } from "@/components/confirm-dialog";
import { FieldError, FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import {
  addAnnouncementAction,
  deleteAnnouncementAction,
  type AnnouncementResult,
} from "./actions";

const ERROR = "Não foi possível salvar. Tente novamente.";

export function AnnouncementForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tone, setTone] = useState<"info" | "warning">("info");
  const [endsOn, setEndsOn] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    let result: AnnouncementResult;
    try {
      result = await addAnnouncementAction({ title, body, tone, endsOn });
    } catch {
      result = { ok: false, formError: ERROR };
    }
    setSaving(false);
    if (result.ok) {
      setTitle("");
      setBody("");
      setEndsOn("");
      setErrors({});
      setFormError(null);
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
        aria-label="Tipo do aviso"
        className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1 sm:max-w-sm"
      >
        {(
          [
            ["info", "Novidade"],
            ["warning", "Atenção"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={tone === value}
            onClick={() => setTone(value)}
            className={cn(
              "h-10 rounded-full text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tone === value
                ? "bg-primary text-primary-foreground"
                : "text-foreground/75 hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-1">
        <Label htmlFor="aviso-titulo">Título</Label>
        <Input
          id="aviso-titulo"
          value={title}
          placeholder="Novo: lembrete pelo WhatsApp"
          aria-invalid={Boolean(errors.title)}
          aria-describedby="aviso-titulo-erro"
          onChange={(event) => setTitle(event.target.value)}
        />
        <FieldError id="aviso-titulo-erro" message={errors.title} />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="aviso-texto">Texto</Label>
        <Textarea
          id="aviso-texto"
          rows={3}
          value={body}
          aria-invalid={Boolean(errors.body)}
          aria-describedby="aviso-texto-erro"
          onChange={(event) => setBody(event.target.value)}
        />
        <FieldError id="aviso-texto-erro" message={errors.body} />
      </div>
      <div className="grid gap-1 sm:max-w-xs">
        <Label htmlFor="aviso-fim">Mostrar até (opcional)</Label>
        <Input
          id="aviso-fim"
          type="date"
          value={endsOn}
          aria-invalid={Boolean(errors.endsOn)}
          aria-describedby="aviso-fim-erro"
          onChange={(event) => setEndsOn(event.target.value)}
        />
        <FieldError id="aviso-fim-erro" message={errors.endsOn} />
      </div>
      <FormError message={formError} />
      <Button type="submit" disabled={saving} className="w-fit">
        {saving ? "Publicando…" : "Publicar para todas as clínicas"}
      </Button>
    </form>
  );
}

export function DeleteAnnouncementButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      disabled={busy}
      className="text-destructive"
      onClick={async () => {
        const sure = await askConfirm({
          title: "Tirar este aviso do painel das clínicas?",
          confirmLabel: "Tirar",
          destructive: true,
        });
        if (!sure) return;
        setBusy(true);
        const result = await deleteAnnouncementAction(id).catch(() => ({
          ok: false,
        }));
        setBusy(false);
        if (result.ok) router.refresh();
        else window.alert(ERROR);
      }}
    >
      Tirar
    </Button>
  );
}
