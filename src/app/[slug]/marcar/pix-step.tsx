"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HOLD_MINUTES } from "@/modules/asaas/rules";

import { Icon } from "../icons";

import { type DepositPayload, pollDeposit } from "./actions";
import { formatCents } from "./confirm-sheet";

const POLL_MS = 4_000;

// Counts down from the time left the server sent.
function useCountdown(msLeft: number) {
  const [left, setLeft] = useState(msLeft);
  useEffect(() => {
    const deadline = Date.now() + msLeft;
    const tick = setInterval(() => {
      const next = Math.max(0, deadline - Date.now());
      setLeft(next);
      if (next === 0) clearInterval(tick);
    }, 1_000);
    return () => clearInterval(tick);
  }, [msLeft]);
  return left;
}

function clock(ms: number) {
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// The time left to pay, with a bar that empties; red in the last minute.
function PixTimer({ left }: { left: number }) {
  const last = left <= 60_000;
  const percent = Math.min(100, (left / (HOLD_MINUTES * 60_000)) * 100);
  return (
    <div className="grid gap-2 rounded-2xl bg-muted p-4">
      <p className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm">
          <Icon name="clock" className="size-4 shrink-0" />
          Tempo para pagar
        </span>
        <span
          role="timer"
          className={cn(
            "font-heading text-3xl font-semibold tabular-nums",
            last && "text-destructive",
          )}
        >
          {clock(left)}
        </span>
      </p>
      <div
        aria-hidden="true"
        className="h-2 overflow-hidden rounded-full bg-foreground/10"
      >
        <div
          className={cn(
            "h-full rounded-full",
            last ? "bg-destructive" : "bg-primary",
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

// The timer in Meus horários: time out, the page reloads its data and the
// server lets the slot go (or shows it confirmed, if she paid).
export function PixTimerRefresh({ msLeft }: { msLeft: number }) {
  const router = useRouter();
  const left = useCountdown(msLeft);
  const over = left === 0;
  useEffect(() => {
    if (over) router.refresh();
  }, [over, router]);
  return <PixTimer left={left} />;
}

// The Pix of the deposit: QR Code, "copia e cola" and the time left. Asks the
// server every few seconds whether it was paid; paid, onPaid shows the
// confirmed booking. Time out, the slot is let go.
export function PixStep({
  slug,
  deposit,
  onPaid,
  onRestart,
}: {
  slug: string;
  deposit: DepositPayload;
  onPaid: () => void;
  onRestart: () => void;
}) {
  const [status, setStatus] = useState(deposit.status);
  const left = useCountdown(deposit.msLeft);
  const open = status === "pending" && left > 0;

  useEffect(() => {
    if (status !== "pending") return;
    let stopped = false;
    const poll = setInterval(async () => {
      try {
        const fresh = await pollDeposit(slug, deposit.appointmentId);
        if (!stopped && fresh) setStatus(fresh.status);
      } catch {
        // Try again on the next tick.
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(poll);
    };
  }, [slug, deposit.appointmentId, status]);

  useEffect(() => {
    if (status === "paid") onPaid();
  }, [status, onPaid]);

  if (!open && status !== "paid") {
    return (
      <section
        aria-labelledby="pix-expirado"
        className="grid gap-4 rounded-[1.5rem] border border-foreground/5 bg-card p-4 shadow-[0_10px_34px_-22px_rgba(29,21,48,0.35)] lg:mx-auto lg:w-full lg:max-w-xl lg:rounded-3xl lg:p-8"
      >
        <h2 id="pix-expirado" className="font-heading text-xl font-semibold">
          O tempo para pagar acabou
        </h2>
        <p className="text-muted-foreground">
          O horário foi liberado. Se ainda quiser, escolha o horário de novo.
        </p>
        <Button type="button" size="lg" onClick={onRestart}>
          Escolher horário
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="pix-sinal"
      className="grid gap-4 rounded-[1.5rem] border border-foreground/5 bg-card p-4 shadow-[0_10px_34px_-22px_rgba(29,21,48,0.35)] lg:mx-auto lg:w-full lg:max-w-xl lg:rounded-3xl lg:p-8"
    >
      <h2 id="pix-sinal" className="font-heading text-xl font-semibold">
        Pague o sinal para garantir o horário
      </h2>
      <p>
        Sinal de{" "}
        <span className="font-semibold">
          {formatCents(deposit.amountCents)}
        </span>{" "}
        por Pix. O horário fica guardado enquanto o tempo corre.
      </p>
      <PixTimer left={left} />
      {deposit.pixPayload ? (
        <PixCode
          payload={deposit.pixPayload}
          qrImageBase64={deposit.qrImageBase64}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          O código do Pix aparece em Meus horários. Se não aparecer, fale com a
          clínica.
        </p>
      )}
      <p role="status" className="text-sm text-muted-foreground">
        Aguardando o pagamento. Esta tela atualiza sozinha.
      </p>
      <p className="text-sm text-muted-foreground">
        Devolvido se você desmarcar com mais de 24h de antecedência.
      </p>
    </section>
  );
}

// The QR Code and the "copia e cola" of a Pix, with its copy button. Also
// used by Meus horários while a deposit waits.
export function PixCode({
  payload,
  qrImageBase64,
}: {
  payload: string;
  qrImageBase64: string | null;
}) {
  const [copied, setCopied] = useState(false);

  const [copyFailed, setCopyFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  }

  return (
    <div className="grid gap-3">
      {qrImageBase64 ? (
        // A data URL from Asaas: next/image adds nothing here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`data:image/png;base64,${qrImageBase64}`}
          alt="QR Code do Pix"
          width={220}
          height={220}
          className="mx-auto rounded-xl bg-white p-2"
        />
      ) : null}
      <p className="text-sm text-muted-foreground">
        Ou copie o código e cole no app do seu banco:
      </p>
      {/* One tap selects the whole code, for when the copy button can't
          reach the clipboard. */}
      <p className="rounded-xl bg-muted p-3 font-mono text-xs break-all select-all">
        {payload}
      </p>
      <Button type="button" size="lg" variant="outline" onClick={copy}>
        <Icon name="copy" />
        {copied ? "Código copiado" : "Copiar código Pix"}
      </Button>
      {copyFailed ? (
        <p role="alert" className="text-sm text-muted-foreground">
          Não deu para copiar sozinho. Toque no código acima para selecionar e
          copie.
        </p>
      ) : null}
    </div>
  );
}
