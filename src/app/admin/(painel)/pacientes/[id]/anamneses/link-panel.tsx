"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { askConfirm } from "@/components/confirm-dialog";
import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";

import { cancelLinkAction, renewLinkAction } from "./actions";
import { WhatsappReady } from "./whatsapp-ready";

// The anamnesis waits for the patient: its link's state, a new link, or the
// clinic taking it back.
export function LinkPanel({
  patientId,
  id,
  state,
  readOnly,
}: {
  patientId: string;
  id: string;
  state: string;
  readOnly: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const renew = () =>
    startTransition(async () => {
      setError(null);
      setWhatsapp(null);
      try {
        const result = await renewLinkAction(patientId, id);
        if (result.ok) setWhatsapp(result.whatsapp);
        else setError(result.message);
      } catch {
        setError("Não foi possível gerar o link. Tente novamente.");
      }
      router.refresh();
    });

  const cancel = async () => {
    const sure = await askConfirm({
      title: "Cancelar o envio?",
      description:
        "O link para de funcionar. O que a paciente já salvou continua aqui.",
      confirmLabel: "Cancelar envio",
    });
    if (!sure) return;
    startTransition(async () => {
      setError(null);
      const result = await cancelLinkAction(patientId, id).catch(() => null);
      if (!result?.ok) {
        setError("Não foi possível cancelar. Recarregue a página.");
      }
      router.refresh();
    });
  };

  return (
    <section className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm md:p-6">
      <p className="font-heading text-lg font-bold">Aguardando paciente</p>
      <p>{state}</p>
      {readOnly ? (
        <p className="font-semibold">Somente leitura</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={pending} onClick={renew}>
            Gerar novo link
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => void cancel()}
          >
            Cancelar envio
          </Button>
        </div>
      )}
      {whatsapp ? <WhatsappReady href={whatsapp} /> : null}
      <FormError message={error} />
    </section>
  );
}
