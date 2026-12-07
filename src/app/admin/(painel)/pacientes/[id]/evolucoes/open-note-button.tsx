"use client";

import { useState, useTransition } from "react";

import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";

import { createLooseAction, openForAppointmentAction } from "./actions";

// "Registrar evolução" (an appointment's note) or "Nova evolução avulsa" (a
// patient's). The action opens the note; only a failure comes back.
export function OpenNoteButton({
  label,
  target,
  variant = "outline",
}: {
  label: string;
  target: { appointmentId: string } | { patientId: string };
  variant?: "default" | "outline";
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="grid justify-items-start gap-2">
      <Button
        type="button"
        variant={variant}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const failed = await (
              "appointmentId" in target
                ? openForAppointmentAction(target.appointmentId)
                : createLooseAction(target.patientId)
            ).catch(() => ({
              ok: false as const,
              message: "Não foi possível abrir a evolução. Tente novamente.",
            }));
            if (failed) setError(failed.message);
          })
        }
      >
        {label}
      </Button>
      <FormError message={error} />
    </div>
  );
}
