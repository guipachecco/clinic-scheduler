"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

import { answerTicketAction } from "./actions";

type Status = "open" | "doing" | "done";

export function AnswerForm({
  id,
  status: initialStatus,
  reply: initialReply,
}: {
  id: string;
  status: Status;
  reply: string | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(initialStatus);
  const [reply, setReply] = useState(initialReply ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setSaved(false);
    const result = await answerTicketAction({ id, status, reply }).catch(
      () => ({ ok: false, formError: "Não foi possível salvar." }),
    );
    setSaving(false);
    if (result.ok) {
      setError(null);
      setSaved(true);
      router.refresh();
    } else setError(result.formError ?? "Não foi possível salvar.");
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3">
      <div className="grid gap-1">
        <Label htmlFor={`resposta-${id}`}>Resposta para a clínica</Label>
        <Textarea
          id={`resposta-${id}`}
          rows={3}
          value={reply}
          placeholder="Ela lê esta resposta na tela de Chamados."
          onChange={(event) => setReply(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <Label htmlFor={`situacao-${id}`}>Situação</Label>
          <NativeSelect
            id={`situacao-${id}`}
            value={status}
            onChange={(event) => setStatus(event.target.value as Status)}
          >
            <option value="open">Aberto</option>
            <option value="doing">Em andamento</option>
            <option value="done">Resolvido</option>
          </NativeSelect>
        </div>
        <Button type="submit" disabled={saving}>
          {saving ? "Salvando…" : "Salvar"}
        </Button>
        {saved ? (
          <span role="status" className="text-sm font-semibold text-[#13774a]">
            Salvo.
          </span>
        ) : null}
      </div>
      <FormError message={error} />
    </form>
  );
}
