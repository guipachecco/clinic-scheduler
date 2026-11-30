"use client";

import { useOptimistic, useState, useTransition } from "react";

import { Switch } from "@/components/ui/switch";

import { setWhatsappRemindersAction } from "./actions";

// The clinic-wide switch for the automatic WhatsApp reminder. Shows the new
// state at once and goes back if the server refuses.
export function ReminderSwitch({ on }: { on: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(on);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function toggle(next: boolean) {
    setFailed(false);
    startTransition(async () => {
      setOptimistic(next);
      const result = await setWhatsappRemindersAction(next).catch(() => ({
        ok: false,
      }));
      if (!result.ok) setFailed(true);
    });
  }

  return (
    <section
      aria-labelledby="lembrete-auto"
      className="grid gap-3 rounded-[1.5rem] border border-foreground/5 bg-card p-5 shadow-[0_18px_40px_-28px_rgba(20,3,58,0.45)]"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h2
            id="lembrete-auto"
            className="font-heading text-lg leading-tight font-bold"
          >
            Lembrete automático pelo WhatsApp
          </h2>
          <p className="text-sm text-muted-foreground">
            {optimistic
              ? "Ligado: a Zemana avisa a cliente antes do horário e ela responde 1 para confirmar ou 2 se não puder vir. Cada mensagem custa R$ 0,17."
              : "Desligado: nenhuma cliente recebe o lembrete automático, nem as que já tinham pedido. Os avisos que você manda por esta tela continuam funcionando."}
          </p>
        </div>
        <Switch
          checked={optimistic}
          disabled={pending}
          onCheckedChange={toggle}
          aria-labelledby="lembrete-auto"
          className="mt-1 shrink-0"
        />
      </div>
      {failed ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          Não foi possível salvar. Tente de novo.
        </p>
      ) : null}
    </section>
  );
}
