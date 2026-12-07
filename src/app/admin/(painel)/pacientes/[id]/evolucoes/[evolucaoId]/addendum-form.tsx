"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NOTE_TEXT_MAX } from "@/modules/clinical-notes/fields";

import { addAddendumAction } from "../actions";

// A dated correction of a completed note. It never changes once added.
export function AddendumForm({
  patientId,
  id,
}: {
  patientId: string;
  id: string;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    if (body.trim() === "") {
      setMessage("Escreva o adendo.");
      return;
    }
    setBusy(true);
    setMessage(null);
    let result;
    try {
      result = await addAddendumAction(patientId, id, body);
    } catch {
      result = { ok: false as const, reason: "error" as const };
    }
    setBusy(false);
    if (!result.ok) {
      setMessage(
        result.reason === "session"
          ? "Sua sessão terminou. Entre de novo em outra aba e tente outra vez."
          : "Não foi possível adicionar o adendo. Tente novamente.",
      );
      return;
    }
    setBody("");
    router.refresh();
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Label htmlFor="addendum">Adicionar adendo</Label>
      <Textarea
        id="addendum"
        rows={3}
        maxLength={NOTE_TEXT_MAX}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <FormError message={message} />
      <Button type="submit" variant="outline" className="w-fit" disabled={busy}>
        Adicionar adendo
      </Button>
    </form>
  );
}
