"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";

import { disconnectMercadoPagoAction } from "../actions";
import { askConfirm } from "@/components/confirm-dialog";
import { toast } from "sonner";

export function DisconnectButton() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={saving}
        onClick={async () => {
          const sure = await askConfirm({
            title: "Desconectar o Mercado Pago?",
            description:
              "Os links já enviados deixam de dar baixa sozinhos aqui.",
            confirmLabel: "Desconectar",
            destructive: true,
          });
          if (!sure) return;
          setSaving(true);
          const result = await disconnectMercadoPagoAction().catch(() => ({
            ok: false,
            formError: "Não foi possível desconectar. Tente novamente.",
          }));
          setSaving(false);
          if (result.ok) {
            toast.success("Mercado Pago desconectado.");
            router.refresh();
          } else setError(result.formError ?? "Não foi possível desconectar.");
        }}
      >
        Desconectar
      </Button>
      <FormError message={error} />
    </span>
  );
}
