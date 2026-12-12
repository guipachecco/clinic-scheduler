import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

import type { Point } from "./distance";

// Finds a clinic's address on the map with OpenStreetMap's Nominatim. Called
// only when a clinic saves a new address (and by `pnpm geocode`), far under
// its limit of one request per second. Only the clinic's public address is
// sent. Any failure gives null: the clinic just shows without a distance.
// https://operations.osmfoundation.org/policies/nominatim/

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
// Nominatim asks every app to identify itself.
const USER_AGENT = "Zemana/1.0 (+https://zemana.com.br)";

export async function geocodeAddress(
  address: string,
  { fetch: fetchImpl = fetch, enabled = env.GEOCODING === "on" } = {},
): Promise<Point | null> {
  if (!enabled) return null;
  const url = new URL(NOMINATIM_URL);
  url.search = new URLSearchParams({
    q: address,
    format: "jsonv2",
    limit: "1",
    countrycodes: "br",
  }).toString();
  try {
    const response = await fetchImpl(url, {
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "pt-BR" },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      logger.warn("geocode failed", { status: response.status });
      return null;
    }
    return parseNominatim(await response.json());
  } catch (error) {
    logger.warn("geocode failed", { error });
    return null;
  }
}

// The first result's lat/lon (strings in Nominatim's JSON), or null.
export function parseNominatim(body: unknown): Point | null {
  if (!Array.isArray(body) || body.length === 0) return null;
  const { lat, lon } = (body[0] ?? {}) as { lat?: unknown; lon?: unknown };
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (
    typeof lat !== "string" ||
    typeof lon !== "string" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}
