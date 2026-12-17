"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { askConfirm } from "@/components/confirm-dialog";
import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";

import {
  cancelSubscriptionAction,
  changePlanAction,
  reactivateSubscriptionAction,
  type SubscriptionActionResult,
} from "./actions";

const FAILED: SubscriptionActionResult = {
  ok: false,
  formError: "Não foi possível concluir agora. Tente de novo em instantes.",
};

function ActionButton({
  label,
  busyLabel,
  done,
  confirm,
  run,
  variant,
}: {
  label: string;
  busyLabel: string;
  done: string;
  confirm?: Parameters<typeof askConfirm>[0];
  run: () => Promise<SubscriptionActionResult>;
  variant?: "outline";
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant={variant}
        disabled={saving}
        onClick={async () => {
          if (confirm && !(await askConfirm(confirm))) return;
          setError(null);
          setSaving(true);
          const result = await run().catch(() => FAILED);
          setSaving(false);
          if (result.ok) {
            toast.success(done);
            router.refresh();
          } else setError(result.formError ?? FAILED.formError!);
        }}
      >
        {saving ? busyLabel : label}
      </Button>
      <FormError message={error} />
    </span>
  );
}

export function PlanButton({
  plan,
  label,
  done,
  confirm,
}: {
  plan: string;
  label: string;
  done: string;
  confirm?: Parameters<typeof askConfirm>[0];
}) {
  return (
    <ActionButton
      label={label}
      busyLabel="Mudando..."
      done={done}
      confirm={confirm}
      variant="outline"
      run={() => changePlanAction(plan)}
    />
  );
}

export function CancelButton() {
  return (
    <ActionButton
      label="Cancelar assinatura"
      busyLabel="Cancelando..."
      done="Assinatura cancelada."
      variant="outline"
      confirm={{
        title: "Cancelar a assinatura?",
        description:
          "As cobranças em aberto são apagadas. Você usa o painel até o fim do período pago; depois ele fica só para leitura. Dá para reativar quando quiser.",
        confirmLabel: "Cancelar assinatura",
        cancelLabel: "Voltar",
        destructive: true,
      }}
      run={cancelSubscriptionAction}
    />
  );
}

export function ReactivateButton() {
  return (
    <ActionButton
      label="Reativar"
      busyLabel="Reativando..."
      done="Assinatura reativada. A cobrança de hoje já está em Pagar."
      run={reactivateSubscriptionAction}
    />
  );
}
