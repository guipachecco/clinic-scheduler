import type { Metadata } from "next";

import { requireClinic } from "@/modules/clients/session";

import { clinicName, whatsappUrl } from "../ui";

import { FichaFlow } from "./ficha-flow";

// No patient data in the title: it would reach the browser history.
export const metadata: Metadata = {
  title: "Ficha",
  robots: { index: false, follow: false },
};

// The anamnesis a clinic sent by link. The patient's name never appears here.
export default async function FichaPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const clinic = await requireClinic((await params).slug);
  return (
    <FichaFlow
      slug={clinic.slug}
      clinicName={clinicName(clinic)}
      whatsapp={clinic.whatsappPhone ? whatsappUrl(clinic.whatsappPhone) : null}
      email={clinic.contactEmail}
    />
  );
}
