"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { PageTitle } from "@/app/[slug]/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { pollSignupAction } from "../../actions";

const POLL_MS = 5000;
// Same look as linkClass (a server module, not importable here).
const linkClass =
  "font-semibold text-primary underline underline-offset-4 inline-flex min-h-11 items-center";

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
        <PageTitle description="Seu pagamento chegou e sua conta está pronta. Entre com o e-mail e a senha que você acabou de criar.">
          Conta criada!
        </PageTitle>
        <Button asChild size="lg">
          <Link href="/admin/entrar">Entrar no painel</Link>
        </Button>
      </>
    );
  }
  if (outcome === "refunded") {
    return (
      <>
        <PageTitle description="Devolvemos os R$ 5,00 do seu Pix porque esse e-mail ou CPF/CNPJ já tem conta.">
          Não foi possível criar a conta
        </PageTitle>
        <a href={helpUrl} className={linkClass}>
          Falar com a gente
        </a>
      </>
    );
  }
  if (outcome === "not_found" || !pix) {
    return (
      <>
        <PageTitle description="Esse Pix venceu ou não existe mais. Se você já pagou, fale com a gente.">
          Pix indisponível
        </PageTitle>
        <Link href="/comecar" className={linkClass}>
          Começar de novo
        </Link>
        <a href={helpUrl} className={linkClass}>
          Falar com a gente
        </a>
      </>
    );
  }

  async function copy() {
    await navigator.clipboard.writeText(pix!.payload);
    setCopied(true);
  }

  return (
    <>
      <PageTitle
        description={`Pague R$ 5,00 no Pix. Para criar a sua conta vamos usar ${email}.`}
      >
        Pague o Pix
      </PageTitle>
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL from Asaas */}
      <img
        src={`data:image/png;base64,${pix.encodedImage}`}
        alt="QR code do Pix de R$ 5,00"
        width={224}
        height={224}
        className="mx-auto rounded-md border bg-white"
      />
      <div className="grid gap-2">
        <Label htmlFor="pix-copia">Pix copia e cola</Label>
        <Input id="pix-copia" readOnly value={pix.payload} />
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? "Copiado!" : "Copiar código"}
        </Button>
      </div>
      <p
        role="status"
        aria-live="polite"
        className="text-sm text-muted-foreground"
      >
        Esperando o pagamento… Esta tela avisa sozinha quando ele chegar.
      </p>
    </>
  );
}
