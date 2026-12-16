"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

import { pollSignupAction } from "../../actions";

const POLL_MS = 5000;

const pillClass = "min-h-14 w-full rounded-full font-heading text-lg font-bold";
const yellowClass = `${pillClass} bg-highlight text-highlight-foreground hover:bg-highlight/90`;

// The title of each state, with a round mark above the final ones.
function Title({
  mark,
  children,
  description,
}: {
  mark?: "✓" | "!";
  children: React.ReactNode;
  description: string;
}) {
  return (
    <div className="grid gap-2">
      {mark ? (
        <span
          aria-hidden="true"
          className={cn(
            "mb-2 grid size-16 place-items-center rounded-full font-heading text-3xl font-extrabold",
            mark === "✓"
              ? "bg-highlight text-highlight-foreground"
              : "bg-accent text-accent-foreground",
          )}
        >
          {mark}
        </span>
      ) : null}
      <h1 className="font-heading text-2xl font-extrabold tracking-tight">
        {children}
      </h1>
      <p className="break-words text-muted-foreground">{description}</p>
    </div>
  );
}

type Outcome = "pending" | "done" | "refunded" | "not_found";

// The Pix screen: QR + copia-e-cola while it waits, asking the server every
// 5 s whether the payment arrived; stops on any final answer, and once the
// draft has expired (or there is no Pix to pay).
export function PixWaiter({
  draftId,
  email,
  expiresAt,
  initialStatus,
  pix,
  helpUrl,
}: {
  draftId: string;
  email: string;
  expiresAt: string;
  initialStatus: string;
  pix: { payload: string; encodedImage: string } | null;
  helpUrl: string;
}) {
  const [outcome, setOutcome] = useState<Outcome>(
    initialStatus === "done" || initialStatus === "refunded"
      ? initialStatus
      : "pending",
  );
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (outcome !== "pending" || !pix) return;
    const timer = setInterval(async () => {
      if (Date.now() >= Date.parse(expiresAt)) {
        setOutcome("not_found");
        return;
      }
      const next = await pollSignupAction(draftId);
      if (next !== "pending") setOutcome(next);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [draftId, outcome, pix, expiresAt]);

  if (outcome === "done") {
    return (
      <>
        <Title
          mark="✓"
          description="Seu pagamento chegou e sua conta está pronta. Entre com o e-mail e a senha que você acabou de criar."
        >
          Conta criada!
        </Title>
        <Button asChild className={yellowClass}>
          <Link href="/admin/entrar">Entrar no painel</Link>
        </Button>
      </>
    );
  }
  if (outcome === "refunded") {
    return (
      <>
        <Title
          mark="!"
          description="Devolvemos os R$ 5,00 do seu Pix porque esse e-mail ou CPF/CNPJ já tem conta."
        >
          Não foi possível criar a conta
        </Title>
        <Button asChild className={yellowClass}>
          <a href={helpUrl}>Falar com a gente</a>
        </Button>
      </>
    );
  }
  if (outcome === "not_found" || !pix) {
    return (
      <>
        <Title
          mark="!"
          description="Esse Pix venceu ou não existe mais. Se você já pagou, fale com a gente."
        >
          Pix indisponível
        </Title>
        <div className="grid gap-3">
          <Button asChild className={yellowClass}>
            <Link href="/comecar">Começar de novo</Link>
          </Button>
          <Button asChild variant="outline" className={pillClass}>
            <a href={helpUrl}>Falar com a gente</a>
          </Button>
        </div>
      </>
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(pix!.payload);
      setCopied(true);
    } catch {
      // Clipboard blocked: leaves the code selected for her to copy.
      codeRef.current?.select();
    }
  }

  return (
    <>
      <Title description={`Para criar a sua conta vamos usar ${email}.`}>
        Falta só o Pix
      </Title>
      <p className="flex items-baseline justify-between gap-3 rounded-xl bg-accent p-4">
        Valor do Pix
        <b className="font-heading text-2xl font-extrabold">R$ 5,00</b>
      </p>
      {/* On her phone the code comes first: she cannot scan her own screen. */}
      <div className="grid gap-3">
        <Label htmlFor="pix-copia">Pix copia e cola</Label>
        <Input id="pix-copia" ref={codeRef} readOnly value={pix.payload} />
        <Button type="button" onClick={copy} className={yellowClass}>
          {copied ? "Copiado!" : "Copiar código"}
        </Button>
        <p className="text-sm text-muted-foreground">
          No app do seu banco, escolha Pix copia e cola, cole o código e
          confirme.
        </p>
      </div>
      <div className="flex flex-col items-center gap-3 border-t pt-6 lg:flex-row lg:gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL from Asaas */}
        <img
          src={`data:image/png;base64,${pix.encodedImage}`}
          alt="QR code do Pix de R$ 5,00"
          width={200}
          height={200}
          className="shrink-0 rounded-2xl border bg-white p-2"
        />
        <p className="text-sm text-muted-foreground">
          Ou aponte a câmera do app do banco para o QR code.
        </p>
      </div>
      <p
        role="status"
        aria-live="polite"
        className="flex items-center gap-3 text-sm text-muted-foreground"
      >
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-full bg-highlight motion-safe:animate-pulse"
        />
        Esperando o pagamento… Esta tela avisa sozinha quando ele chegar.
      </p>
    </>
  );
}
