// Finds every clinic's saved address on the map (OpenStreetMap), for the
// clinics that existed before migration 0052. New addresses are found when the
// clinic saves its page. Run `pnpm geocode`; one request a second, as
// Nominatim asks.
import { endPools } from "../src/db/client";
import { refreshClinicLocation } from "../src/modules/clinic-page/panel";
import { listClinics } from "../src/modules/clinics/clinics";

const PAUSE_MS = 1_100;

async function main() {
  const clinics = await listClinics();
  let found = 0;
  for (const [index, clinic] of clinics.entries()) {
    if (index > 0) await new Promise((done) => setTimeout(done, PAUSE_MS));
    const ok = await refreshClinicLocation(clinic.id);
    if (ok) found += 1;
    console.log(`${ok ? "achou   " : "sem mapa"}  ${clinic.slug}`);
  }
  console.log(`\n${found} de ${clinics.length} clínicas no mapa.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => endPools());
