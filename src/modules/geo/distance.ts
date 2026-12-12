export type Point = { latitude: number; longitude: number };

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

// Straight-line distance over the Earth's surface (haversine), in km.
export function distanceKm(a: Point, b: Point): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

// Nearest first; the items without a location keep their order at the end.
// Each item gets its distance (null when it has no location).
export function sortByDistance<T extends { location: Point | null }>(
  items: T[],
  from: Point,
): (T & { distance: number | null })[] {
  const measured = items.map((item) => ({
    ...item,
    distance: item.location ? distanceKm(from, item.location) : null,
  }));
  // Array.sort is stable: equal items keep their order.
  return measured.sort((a, b) => {
    if (a.distance === null) return b.distance === null ? 0 : 1;
    if (b.distance === null) return -1;
    return a.distance - b.distance;
  });
}

// "800 m", "2,3 km", "15 km": meters under 1 km, one decimal under 10 km.
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  if (km < 10) return `${km.toFixed(1).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}
