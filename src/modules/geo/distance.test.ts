import { describe, expect, it } from "vitest";

import { distanceKm, formatDistance, sortByDistance } from "./distance";

describe("distanceKm", () => {
  it("is zero for the same point", () => {
    const p = { latitude: -27.6, longitude: -48.5 };
    expect(distanceKm(p, p)).toBe(0);
  });

  it("measures São Paulo to Rio at about 360 km", () => {
    const sp = { latitude: -23.5505, longitude: -46.6333 };
    const rio = { latitude: -22.9068, longitude: -43.1729 };
    expect(distanceKm(sp, rio)).toBeGreaterThan(350);
    expect(distanceKm(sp, rio)).toBeLessThan(365);
  });
});

describe("sortByDistance", () => {
  it("puts the nearest first and the ones without a location last", () => {
    const here = { latitude: -23.55, longitude: -46.63 };
    const items = [
      { id: "sem-1", location: null },
      { id: "longe", location: { latitude: -22.9, longitude: -43.17 } },
      { id: "perto", location: { latitude: -23.56, longitude: -46.64 } },
      { id: "sem-2", location: null },
    ];
    const sorted = sortByDistance(items, here);
    expect(sorted.map((item) => item.id)).toEqual([
      "perto",
      "longe",
      "sem-1",
      "sem-2",
    ]);
    expect(sorted[0]!.distance).toBeLessThan(2);
    expect(sorted[2]!.distance).toBeNull();
  });
});

describe("formatDistance", () => {
  it("shows meters under 1 km, never below 100 m", () => {
    expect(formatDistance(0.01)).toBe("100 m");
    expect(formatDistance(0.84)).toBe("800 m");
  });

  it("shows one decimal under 10 km and whole km above", () => {
    expect(formatDistance(2.34)).toBe("2,3 km");
    expect(formatDistance(15.4)).toBe("15 km");
  });
});
