import type { Metadata } from "next";

import { QUOTE_URL } from "@/app/landing/quote-link";
import { PageTitle } from "@/app/[slug]/ui";
import {
  formatBRL,
  planCents,
  planFromParam,
  pricingFor,
} from "@/app/landing/pricing";
import { signupOpen } from "@/modules/billing/zemana-asaas";

import { AuthShell, authLinkClass } from "../auth-shell";

import { SignupArt, SignupProvider } from "./signup-art";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Começar" };

export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<{ plano?: string | string[] }>;
}) {
  const { plano } = await searchParams;
  if (!signupOpen()) {
    return (
      <AuthShell>
        <PageTitle description="Chama a gente no WhatsApp que a sua agenda sai pronta da conversa.">
          A gente monta com você
        </PageTitle>
        <a href={QUOTE_URL} className={authLinkClass}>
          Falar no WhatsApp
        </a>
      </AuthShell>
    );
  }
  // Prices shown are the regular ones (from month 2); the first month is R$ 5.
  const plans = pricingFor(new Date()).plans.map((p) => ({
    id: p.id,
    name: p.name,
    audience: p.audience,
    price: formatBRL(planCents(p.id).regularCents),
  }));
  return (
    <SignupProvider initial={{ plan: planFromParam(plano) ?? "ponto" }}>
      <AuthShell art={<SignupArt />}>
        <SignupForm plans={plans} />
      </AuthShell>
    </SignupProvider>
  );
}
