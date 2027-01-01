import type { Metadata } from "next";

import "@fontsource-variable/bricolage-grotesque/wdth.css";
import "./landing/landing.css";

import { JsonLd } from "./json-ld";
import { CookieNotice } from "./landing/cookie-notice/cookie-notice";
import { Faq } from "./landing/faq";
import { Features } from "./landing/features";
import { FinalCta } from "./landing/final-cta";
import { Hero } from "./landing/hero";
import { LossSection } from "./landing/loss-section";
import { HowItWorks } from "./landing/how-it-works";
import { InsideSection } from "./landing/inside-section";
import { pricingFor } from "./landing/pricing";
import { PricingSection } from "./landing/pricing-section";
import { SiteFooter } from "./landing/site-footer";
import { LaunchBanner } from "./landing/launch-banner";
import { SiteHeader } from "./landing/site-header";
import { SourceTag } from "./landing/source-tag";
import { StartSteps } from "./landing/start-steps";
import { TalkBar } from "./landing/talk-bar";
import { SITE_URL } from "./site-url";

const TITLE = "Zemana — agenda online pra quem atende com horário marcado";

// Built per request so the description always follows the current prices.
function describe(now: Date): string {
  const { price } = pricingFor(now).plans[0];
  return `Agendamento pelo link, agenda, fichas das clientes, financeiro e uma página com avaliações e fidelidade. Planos a partir de ${price} por mês, com o 1º mês grátis.`;
}

export async function generateMetadata(): Promise<Metadata> {
  const description = describe(new Date());
  return {
    title: { absolute: TITLE },
    description,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      siteName: "Zemana",
      title: TITLE,
      description,
    },
  };
}

// Tells search engines what Zemana is (structured data, schema.org).
function zemanaJsonLd(description: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: "Zemana",
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/icon.png`,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: "Zemana",
        url: `${SITE_URL}/`,
        inLanguage: "pt-BR",
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "SoftwareApplication",
        name: "Zemana",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description,
        url: `${SITE_URL}/`,
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
    ],
  };
}

// The Zemana landing page. It renders static content only (no database): the
// session-aware header link is a client island, and the cookie notice only
// reads its own cookie.
export default function HomePage() {
  const jsonLd = zemanaJsonLd(describe(new Date()));
  return (
    <div className="flex flex-1 flex-col overflow-x-clip">
      <LaunchBanner />
      <SiteHeader />
      <main className="flex-1">
        <Hero />
        <div>
          <LossSection />
          <HowItWorks />
          <Features />
          <InsideSection />
          <PricingSection />
          <StartSteps />
          <Faq />
          <FinalCta />
          <TalkBar />
        </div>
      </main>
      <SiteFooter />
      <JsonLd data={jsonLd} />
      <CookieNotice />
      <SourceTag />
    </div>
  );
}
