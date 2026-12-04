"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { FormError } from "@/components/form-message";

import { createAnamnesisAction } from "./actions";
import { TemplateButton, type TemplateChoice } from "./template-button";

// Creates the anamnesis (prefilled from the latest one of the same template)
// and opens it.
export function NewAnamnesisButton({
  patientId,
  templates,
}: {
  patientId: string;
  templates: TemplateChoice[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="grid justify-items-end gap-2">
      <TemplateButton
        label="Nova anamnese"
        templates={templates}
        disabled={pending}
        onChoose={(templateId) =>
          startTransition(async () => {
            setError(null);
            let result;
            try {
              result = await createAnamnesisAction(patientId, templateId);
            } catch {
              result = {
                ok: false as const,
                message: "Não foi possível criar a anamnese. Tente novamente.",
              };
            }
            if (!result.ok) {
              setError(result.message);
              return;
            }
            router.push(
              `/admin/pacientes/${patientId}/anamneses/${result.id}` as Route,
            );
          })
        }
      />
      <FormError message={error} />
    </div>
  );
}
