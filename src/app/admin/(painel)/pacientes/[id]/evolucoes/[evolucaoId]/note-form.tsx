"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { askConfirm } from "@/components/confirm-dialog";
import { FieldError, FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  NOTE_PRODUCTS_MAX,
  NOTE_TEXT_MAX,
  type NoteInput,
} from "@/modules/clinical-notes/fields";

import {
  completeNoteAction,
  deleteNoteAction,
  saveNoteAction,
} from "../actions";

// The draft of a session note. Saved by a button (no autosave); nothing of it
// is kept in the browser. "Concluir" saves first, then locks it.

type ProductRow = {
  name: string;
  quantity: string;
  lot: string;
  expiry: string;
};

const MESSAGES = {
  conflict:
    "Alguém salvou esta evolução em outra aba. Recarregue para ver a versão nova.",
  session:
    "Sua sessão terminou. Entre de novo em outra aba e tente outra vez: o que você digitou continua aqui.",
  error: "Não foi possível salvar. Tente novamente.",
  invalid: "Confira os campos destacados.",
  incomplete: "Preencha o que foi feito antes de concluir.",
} as const;

const TEXTS = [
  ["procedure", "O que foi feito"],
  ["complication", "Intercorrência"],
  ["guidance", "Orientação"],
  ["nextSteps", "Próxima conduta"],
] as const;

type TextKey = (typeof TEXTS)[number][0];

export function NoteForm({
  patientId,
  id,
  initial,
  initialUpdatedAt,
  professionals,
  today,
  latestProcedure,
}: {
  patientId: string;
  id: string;
  initial: NoteInput;
  initialUpdatedAt: string;
  professionals: { id: string; name: string }[];
  today: string;
  latestProcedure: string | null;
}) {
  const router = useRouter();
  const [professionalId, setProfessionalId] = useState(initial.professionalId);
  const [performedOn, setPerformedOn] = useState(initial.performedOn);
  const [texts, setTexts] = useState<Record<TextKey, string>>({
    procedure: initial.procedure,
    complication: initial.complication,
    guidance: initial.guidance,
    nextSteps: initial.nextSteps,
  });
  const [products, setProducts] = useState<ProductRow[]>(
    initial.products.map((p) => ({
      ...p,
      quantity: p.quantity === null ? "" : String(p.quantity),
    })),
  );
  const [version, setVersion] = useState(initialUpdatedAt);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const note = (): NoteInput => ({
    professionalId,
    performedOn,
    ...texts,
    products: products.map((p) => ({
      name: p.name,
      quantity: p.quantity.trim() === "" ? null : Number(p.quantity),
      lot: p.lot,
      expiry: p.expiry,
    })),
  });

  // The new version on success; null after showing what went wrong.
  async function save(): Promise<string | null> {
    setMessage(null);
    setStatus(null);
    setFieldErrors({});
    let result;
    try {
      result = await saveNoteAction(patientId, id, note(), version);
    } catch {
      result = { ok: false as const, reason: "error" as const };
    }
    if (!result.ok) {
      setFieldErrors(result.fieldErrors ?? {});
      setMessage(MESSAGES[result.reason]);
      return null;
    }
    setVersion(result.updatedAt);
    return result.updatedAt;
  }

  async function onSave() {
    setBusy(true);
    if (await save()) setStatus("Rascunho salvo.");
    setBusy(false);
  }

  async function onComplete() {
    const sure = await askConfirm({
      title: "Concluir esta evolução?",
      description:
        "Depois de concluída, a evolução não muda. Correções viram adendo.",
      confirmLabel: "Concluir",
    });
    if (!sure) return;
    setBusy(true);
    const saved = await save();
    if (saved) {
      let result;
      try {
        result = await completeNoteAction(patientId, id, saved);
      } catch {
        result = { ok: false as const, reason: "error" as const };
      }
      if (result.ok) {
        router.refresh();
        return;
      }
      setMessage(MESSAGES[result.reason]);
    }
    setBusy(false);
  }

  async function onDelete() {
    const sure = await askConfirm({
      title: "Apagar este rascunho?",
      description: "Não dá para desfazer.",
      confirmLabel: "Apagar",
      destructive: true,
    });
    if (!sure) return;
    setBusy(true);
    let result;
    try {
      result = await deleteNoteAction(patientId, id);
    } catch {
      result = { ok: false as const, reason: "error" as const };
    }
    // On success the action goes back to the record.
    if (!result.ok) {
      setMessage(
        result.reason === "session" ? MESSAGES.session : MESSAGES.error,
      );
      setBusy(false);
    }
  }

  async function copyLatest() {
    if (latestProcedure === null) return;
    if (texts.procedure.trim() !== "") {
      const sure = await askConfirm({
        title: "Trocar o que foi feito?",
        description:
          'O texto de "O que foi feito" será trocado pelo da última evolução concluída.',
        confirmLabel: "Trocar",
      });
      if (!sure) return;
    }
    setTexts((current) => ({ ...current, procedure: latestProcedure }));
  }

  const setProduct = (index: number, values: Partial<ProductRow>) =>
    setProducts((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...values } : row)),
    );

  return (
    <form
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave();
      }}
    >
      <div className="grid gap-5 rounded-2xl border bg-card p-5 shadow-sm md:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-2">
            <Label htmlFor="professionalId">Profissional</Label>
            <NativeSelect
              id="professionalId"
              value={professionalId}
              onChange={(event) => setProfessionalId(event.target.value)}
              aria-invalid={fieldErrors.professionalId ? true : undefined}
              aria-describedby={
                fieldErrors.professionalId ? "professionalId-error" : undefined
              }
            >
              {professionals.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </NativeSelect>
            <FieldError
              id="professionalId-error"
              message={fieldErrors.professionalId}
            />
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="performedOn">Data</Label>
            <Input
              id="performedOn"
              type="date"
              className="w-auto"
              value={performedOn}
              max={today}
              onChange={(event) => setPerformedOn(event.target.value)}
              aria-invalid={fieldErrors.performedOn ? true : undefined}
              aria-describedby={
                fieldErrors.performedOn ? "performedOn-error" : undefined
              }
            />
            <FieldError
              id="performedOn-error"
              message={fieldErrors.performedOn}
            />
          </div>
        </div>

        {TEXTS.map(([key, label]) => (
          <div key={key} className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor={key}>{label}</Label>
              {key === "procedure" && latestProcedure !== null ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void copyLatest()}
                >
                  Usar a última como base
                </Button>
              ) : null}
            </div>
            <Textarea
              id={key}
              rows={key === "procedure" ? 5 : 3}
              maxLength={NOTE_TEXT_MAX}
              value={texts[key]}
              onChange={(event) =>
                setTexts((current) => ({
                  ...current,
                  [key]: event.target.value,
                }))
              }
            />
          </div>
        ))}

        <fieldset
          className="grid min-w-0 gap-3"
          aria-describedby={fieldErrors.products ? "products-error" : undefined}
        >
          <legend className="mb-2 text-sm font-medium">Produtos e lotes</legend>
          <p className="text-sm text-muted-foreground">
            Só para registro: o estoque não muda.
          </p>
          {products.map((row, index) => (
            <div
              key={index}
              className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end"
            >
              <ProductField
                label={`Produto ${index + 1}`}
                value={row.name}
                maxLength={120}
                onChange={(name) => setProduct(index, { name })}
              />
              <ProductField
                label="Quantidade"
                labelSuffix={index + 1}
                value={row.quantity}
                inputMode="numeric"
                maxLength={3}
                onChange={(quantity) =>
                  setProduct(index, { quantity: quantity.replace(/\D/g, "") })
                }
              />
              <ProductField
                label="Lote"
                labelSuffix={index + 1}
                value={row.lot}
                maxLength={60}
                onChange={(lot) => setProduct(index, { lot })}
              />
              <ProductField
                label="Validade"
                labelSuffix={index + 1}
                value={row.expiry}
                maxLength={20}
                onChange={(expiry) => setProduct(index, { expiry })}
              />
              <Button
                type="button"
                variant="ghost"
                onClick={() =>
                  setProducts((rows) => rows.filter((_, i) => i !== index))
                }
              >
                Remover<span className="sr-only"> produto {index + 1}</span>
              </Button>
            </div>
          ))}
          <FieldError id="products-error" message={fieldErrors.products} />
          {products.length < NOTE_PRODUCTS_MAX ? (
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={() =>
                setProducts((rows) => [
                  ...rows,
                  { name: "", quantity: "", lot: "", expiry: "" },
                ])
              }
            >
              Adicionar produto
            </Button>
          ) : null}
        </fieldset>

        <p className="text-sm text-muted-foreground">
          Registrado pela conta da clínica.
        </p>
      </div>

      <FormError message={message} />
      {status ? (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          Salvar rascunho
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void onComplete()}
        >
          Concluir
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="text-destructive"
          disabled={busy}
          onClick={() => void onDelete()}
        >
          Apagar rascunho
        </Button>
      </div>
    </form>
  );
}

function ProductField({
  label,
  value,
  onChange,
  maxLength,
  inputMode,
  labelSuffix,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  inputMode?: "numeric";
  labelSuffix?: number;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      <span>
        {label}
        {labelSuffix ? <span className="sr-only"> {labelSuffix}</span> : null}
      </span>
      <Input
        value={value}
        maxLength={maxLength}
        inputMode={inputMode}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
