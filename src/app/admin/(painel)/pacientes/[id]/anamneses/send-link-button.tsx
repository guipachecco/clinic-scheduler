"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { FormError } from "@/components/form-message";

import { sendLinkAction, type LinkActionResult } from "./actions";
import { TemplateButton, type TemplateChoice } from "./template-button";
import { WhatsappReady } from "./whatsapp-ready";

// Creates a blank anamnesis for the patient to answer and the WhatsApp message
// that takes the link to her.
export function SendLinkButton({
  patientId,
  templates,
}: {
  patientId: string;
  templates: TemplateChoice[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<LinkActionResult | null>(null);

  const send = (templateId: string) =>
    startTransition(async () => {
      setResult(null);
      let next: LinkActionResult;
      try {
        next = await sendLinkAction(patientId, templateId);
      } catch {
        next = {
          ok: false,
          message: "Não foi possível gerar o link. Tente novamente.",
        };
      }
      setResult(next);
      if (next.ok) router.refresh();
    });

  return (
    <div className="grid justify-items-end gap-2">
      <TemplateButton
        label="Enviar para a paciente"
        templates={templates}
        disabled={pending}
        onChoose={send}
      />
      {result?.ok ? <WhatsappReady href={result.whatsapp} /> : null}
      <FormError message={result && !result.ok ? result.message : null} />
    </div>
  );
}
