"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { FieldError, FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  CANCELLATION_REASON_LABELS,
  type CancellationReason,
  type Status,
} from "@/modules/appointments/fields";

import { changeStatusAction } from "../actions";

const REFUND_PENDING =
  "O reembolso foi pedido e está aguardando sua aprovação no app do Asaas.";
const STATUS_ERROR = "Não foi possível mudar o status. Tente novamente.";

const ACTION_LABELS: Record<Exclude<Status, "requested">, string> = {
  confirmed: "Confirmar",
  completed: "Marcar como concluído",
  no_show: "Marcar falta",
  cancelled: "Cancelar agendamento",
};

const REASONS = Object.entries(CANCELLATION_REASON_LABELS) as [
  CancellationReason,
  string,
][];

type CancelledBy = "patient" | "clinic";

const CANCELLED_BY: [CancelledBy, string][] = [
  ["patient", "A cliente"],
  ["clinic", "A clínica"],
];

const BY_ERROR = "Escolha quem desmarcou.";

// Stays mounted across refreshes, so its status message survives the
// transition that removes every button (a cancellation).
export function StatusActions({
  id,
  allowedTransitions,
  depositPending = false,
  depositCancel,
  inPanel = false,
  onChanged,
}: {
  id: string;
  allowedTransitions: Status[];
  // Held for a Pix deposit: confirming by hand cancels the charge.
  depositPending?: boolean;
  // A paid Pix deposit: cancelling asks who called it off. `patientRefunds`
  // is whether the patient's cancellation still gets the deposit back (more
  // than 24h before); the clinic's always does.
  depositCancel?: { amount: string; patientRefunds: boolean };
  // The agenda's narrow panel: full-width buttons, cancelling as a quiet one.
  inPanel?: boolean;
  // Outside the appointment's page (the agenda's panel): reload its data too.
  onChanged?: () => void;
}) {
  const router = useRouter();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState<CancellationReason | "">("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [by, setBy] = useState<CancelledBy | "">("");
  const [byError, setByError] = useState<string | null>(null);
  // Asaas refused the refund: she may cancel and give it back herself.
  const [refundFailed, setRefundFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const messageRef = useRef<HTMLParagraphElement>(null);
  const focusMessage = useRef(false);

  // After a refresh the clicked button may be gone (a cancellation removes
  // them all), so focus moves to the message instead of dropping to <body>.
  useEffect(() => {
    if (message && focusMessage.current) messageRef.current?.focus();
    focusMessage.current = false;
  }, [message]);

  useEffect(() => {
    if (cancelling) document.getElementById("cancellation-reason")?.focus();
  }, [cancelling]);

  async function change(to: Status, skipRefund = false) {
    if (to === "cancelled" && !reason) {
      setReasonError("Escolha o motivo do cancelamento.");
      document.getElementById("cancellation-reason")?.focus();
      return;
    }
    if (to === "cancelled" && depositCancel && !by) {
      setByError(BY_ERROR);
      document.getElementById("cancelled-by-patient")?.focus();
      return;
    }
    setPending(true);
    setFormError(null);
    setReasonError(null);
    setByError(null);
    setMessage("");
    let result;
    try {
      result = await changeStatusAction(
        to === "cancelled"
          ? {
              id,
              to,
              reason,
              ...(by ? { by } : {}),
              ...(skipRefund ? { skipRefund } : {}),
            }
          : { id, to },
      );
    } catch {
      setFormError(STATUS_ERROR);
      return;
    } finally {
      setPending(false);
    }
    if (!result.ok) {
      const fieldError = result.fieldErrors?.reason;
      const byFieldError = result.fieldErrors?.by;
      if (fieldError) setReasonError(fieldError);
      // Without the fieldset on the page, its error shows as the form's.
      else if (byFieldError && depositCancel) setByError(byFieldError);
      else setFormError(result.formError ?? byFieldError ?? STATUS_ERROR);
      setRefundFailed(Boolean(result.refundFailed));
      // Paid meanwhile: the refreshed page asks who called it off.
      if (result.stale) {
        onChanged?.();
        router.refresh();
      }
      return;
    }
    focusMessage.current = true;
    setCancelling(false);
    setReason("");
    setBy("");
    setRefundFailed(false);
    setMessage(
      to === "cancelled"
        ? result.refundPending
          ? `Agendamento cancelado. ${REFUND_PENDING}`
          : "Agendamento cancelado."
        : "Status atualizado.",
    );
    onChanged?.();
    router.refresh();
  }

  const buttons = allowedTransitions.filter(
    (to): to is Exclude<Status, "requested"> => to !== "requested",
  );
  // In the panel, cancelling comes after everything else.
  if (inPanel) {
    buttons.sort(
      (a, b) => Number(a === "cancelled") - Number(b === "cancelled"),
    );
  }

  return (
    <div className={cn("grid", inPanel ? "gap-2" : "gap-4")}>
      {depositPending && buttons.includes("confirmed") ? (
        <p className="text-sm text-muted-foreground">
          Ao confirmar, a cobrança do sinal por Pix é cancelada no Asaas e
          nenhuma venda é criada.
        </p>
      ) : null}
      {buttons.length > 0 ? (
        <div className={cn("flex flex-wrap", inPanel ? "gap-2" : "gap-3")}>
          {buttons.map((to) => (
            <Button
              key={to}
              type="button"
              variant={
                to === "cancelled"
                  ? inPanel
                    ? "ghost"
                    : "outline"
                  : inPanel && to !== "confirmed"
                    ? "outline"
                    : "default"
              }
              className={cn(
                inPanel && "flex-1 px-2 text-sm",
                inPanel &&
                  to === "cancelled" &&
                  "basis-full text-destructive hover:bg-destructive/10 hover:text-destructive",
              )}
              disabled={pending || (to === "cancelled" && cancelling)}
              onClick={() => {
                if (to === "cancelled") {
                  setCancelling(true);
                  return;
                }
                void change(to);
              }}
            >
              {ACTION_LABELS[to]}
            </Button>
          ))}
        </div>
      ) : null}

      {cancelling && buttons.includes("cancelled") ? (
        <div className="grid gap-3 rounded-lg border p-4">
          <div className="grid gap-2 sm:max-w-sm">
            <Label htmlFor="cancellation-reason">Motivo do cancelamento</Label>
            <NativeSelect
              id="cancellation-reason"
              value={reason}
              aria-invalid={Boolean(reasonError)}
              aria-describedby={
                reasonError ? "cancellation-reason-error" : undefined
              }
              onChange={(event) =>
                setReason(event.target.value as CancellationReason | "")
              }
            >
              <option value="">Escolha o motivo</option>
              {REASONS.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </NativeSelect>
            <FieldError
              id="cancellation-reason-error"
              message={reasonError ?? undefined}
            />
          </div>
          {depositCancel ? (
            <fieldset
              className="grid gap-2"
              aria-describedby={byError ? "cancelled-by-error" : undefined}
            >
              <legend className="mb-1 text-sm font-medium">
                Quem desmarcou?
              </legend>
              <div className="flex flex-wrap gap-4">
                {CANCELLED_BY.map(([value, label]) => (
                  <label
                    key={value}
                    className="flex h-11 items-center gap-2 text-sm"
                  >
                    <input
                      id={`cancelled-by-${value}`}
                      type="radio"
                      name="cancelled-by"
                      value={value}
                      checked={by === value}
                      onChange={() => {
                        setBy(value);
                        setByError(null);
                        setRefundFailed(false);
                      }}
                      className="size-5 accent-primary"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <FieldError
                id="cancelled-by-error"
                message={byError ?? undefined}
              />
              {by ? (
                <p className="text-sm text-muted-foreground">
                  {by === "clinic" || depositCancel.patientRefunds
                    ? `O sinal de ${depositCancel.amount} volta para a cliente por Pix.`
                    : `O sinal de ${depositCancel.amount} fica com você.`}
                </p>
              ) : null}
            </fieldset>
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => void change("cancelled")}
            >
              {pending ? "Salvando..." : "Confirmar cancelamento"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setCancelling(false);
                setReasonError(null);
                setByError(null);
                setRefundFailed(false);
              }}
            >
              Voltar
            </Button>
          </div>
          {refundFailed && depositCancel ? (
            <div className="grid gap-2">
              <p className="text-sm text-muted-foreground">
                Se você já devolveu o sinal de {depositCancel.amount} por outro
                meio, pode cancelar sem a devolução pelo Asaas.
              </p>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => void change("cancelled", true)}
                >
                  Cancelar sem devolver pelo Asaas
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <FormError message={formError} />
      <p
        ref={messageRef}
        tabIndex={-1}
        role="status"
        className={cn(
          "text-sm outline-none",
          inPanel ? "empty:sr-only" : "min-h-5",
        )}
      >
        {message}
      </p>
    </div>
  );
}
