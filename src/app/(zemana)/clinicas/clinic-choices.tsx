import type { Route } from "next";
import Link from "next/link";

import type { listPublicClinics } from "@/modules/clients/my-clinics";
import { clinicSearchText } from "@/modules/clients/my-clinics-list";
import { MY_CLINICS_PATH } from "@/modules/clients/safe-next";

import { ClinicCardHeader } from "../clinic-card";

import { PublicClinicList } from "./public-clinic-list";

// The clinics to pick from. Each opens its own signup (signed in: only her
// name and phone) and comes back to "Suas clínicas".
export function ClinicChoices({
  clinics,
  initialQuery,
}: {
  clinics: Awaited<ReturnType<typeof listPublicClinics>>;
  initialQuery?: string;
}) {
  const next = encodeURIComponent(MY_CLINICS_PATH);
  return (
    <PublicClinicList
      initialQuery={initialQuery}
      entries={clinics.map((clinic) => ({
        slug: clinic.slug,
        searchText: clinicSearchText(clinic),
        location: clinic.location,
        card: (
          <Link
            href={`/${clinic.slug}/cadastro?next=${next}` as Route}
            className="block rounded-2xl border bg-card p-2 pb-3 transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ClinicCardHeader clinic={clinic} address={clinic.address} />
          </Link>
        ),
      }))}
    />
  );
}
