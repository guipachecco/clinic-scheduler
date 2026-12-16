import type { Metadata } from "next";
import Link from "next/link";

import { PageTitle } from "@/app/[slug]/ui";
import { QUOTE_URL } from "@/app/landing/quote-link";
import { getSignupPix } from "@/modules/billing/signup";
import { zemanaAsaasConfigured } from "@/modules/billing/zemana-asaas";

import { AuthShell, authLinkClass } from "../../../auth-shell";

import { SignupArt, SignupProvider } from "../../signup-art";

import { PixWaiter } from "./pix-waiter";

export const metadata: Metadata = {
  title: "Pague o Pix",
  robots: { index: false },
};

export default async function PixPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const draft = zemanaAsaasConfigured() ? await getSignupPix(id) : null;
  if (!draft) {
    return (
      <AuthShell>
        <PageTitle description="Não encontramos esse cadastro. Ele pode ter vencido.">
          Cadastro não encontrado
        </PageTitle>
        <Link href="/comecar" className={authLinkClass}>
          Começar de novo
        </Link>
        <a href={QUOTE_URL} className={authLinkClass}>
          Falar com a gente
        </a>
      </AuthShell>
    );
  }
  const { businessName, businessType, slug } = draft;
  return (
    <SignupProvider initial={{ businessName, businessType, slug }}>
      <AuthShell art={<SignupArt compact />}>
        <PixWaiter
          draftId={id}
          email={draft.email}
          expiresAt={draft.expiresAt}
          initialStatus={draft.status}
          pix={draft.pix}
          helpUrl={QUOTE_URL}
        />
      </AuthShell>
    </SignupProvider>
  );
}
