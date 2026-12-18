// Campaign "Ano novo, ponto final." ends 07/01/2027 23:59 in São Paulo (UTC-3).
const CAMPAIGN_ENDS_AT = new Date("2027-01-08T03:00:00Z");

// Campaign band above the header.
// shortcut: the landing is static, so the date is checked at build time; the
// band only leaves on the first deploy after the campaign. Delete this file then.
export function LaunchBanner() {
  if (new Date() >= CAMPAIGN_ENDS_AT) return null;

  return (
    <a
      href="#landing-pricing"
      className="block bg-brand px-4 py-2 text-center text-sm text-brand-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-highlight focus-visible:ring-inset"
    >
      <strong className="font-heading text-highlight">
        Ano novo, ponto final.
      </strong>{" "}
      Comece 2027 com o 1º mês por R$ 5. Ver planos
    </a>
  );
}
