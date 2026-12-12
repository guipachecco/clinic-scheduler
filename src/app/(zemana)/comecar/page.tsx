import type { Metadata } from "next";

import { QUOTE_URL } from "@/app/landing/quote-link";
import { PageTitle } from "@/app/[slug]/ui";
import {
  formatBRL,
  planCents,
  planFromParam,
  pricingFor,
} from "@/app/landing/pricing";
import { zemanaAsaasConfigured } from "@/modules/billing/zemana-asaas";

import { AuthArt } from "../auth-art";
import { AuthShell, authLinkClass } from "../auth-shell";

import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Começar" };

export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<{ plano?: string | string[] }>;
}) {
  const { plano } = await searchParams;
  if (!zemanaAsaasConfigured()) {
    return (
      <AuthShell>
        <PageTitle description="O cadastro está indisponível agora.">
          Cadastro indisponível
        </PageTitle>
        <a href={QUOTE_URL} className={authLinkClass}>
          Fale com a gente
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
    <AuthShell
      art={
        <AuthArt
          sticker="1º mês por R$ 5"
          lines={["Sua agenda", "no ar", "hoje."]}
          note="Página para suas clientes marcarem, lembretes no WhatsApp e o seu painel. Depois do 1º mês, o plano que você escolher; cancele quando quiser."
        />
      }
    >
      <PageTitle description="Preencha, pague R$ 5,00 no Pix e sua conta fica pronta na hora.">
        Comece seu primeiro mês por R$ 5,00
      </PageTitle>
      <SignupForm plans={plans} defaultPlan={planFromParam(plano)} />
    </AuthShell>
  );
}
