import { describe, expect, it, vi } from "vitest";

import { geocodeAddress, parseNominatim } from "./geocode";

describe("parseNominatim", () => {
  it("reads the first result", () => {
    expect(
      parseNominatim([
        { lat: "-27.5954", lon: "-48.5480" },
        { lat: "0", lon: "0" },
      ]),
    ).toEqual({ latitude: -27.5954, longitude: -48.548 });
  });

  it("gives null for no result or a broken one", () => {
    expect(parseNominatim([])).toBeNull();
    expect(parseNominatim({ error: "x" })).toBeNull();
    expect(parseNominatim([{ lat: "abc", lon: "1" }])).toBeNull();
    expect(parseNominatim([{ lat: "95", lon: "1" }])).toBeNull();
  });
});

describe("geocodeAddress", () => {
  it("asks Nominatim for Brazil only and identifies the app", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify([{ lat: "-23.5", lon: "-46.6" }])),
      );
    await expect(
      geocodeAddress("Rua A, 1 - São Paulo", { fetch, enabled: true }),
    ).resolves.toEqual({ latitude: -23.5, longitude: -46.6 });
    const [url, init] = fetch.mock.calls[0] as [URL, RequestInit];
    expect(url.searchParams.get("countrycodes")).toBe("br");
    expect(url.searchParams.get("q")).toBe("Rua A, 1 - São Paulo");
    expect((init.headers as Record<string, string>)["User-Agent"]).toMatch(
      /Zemana/,
    );
  });

  it("gives null when Nominatim fails", async () => {
    const offline = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(
      geocodeAddress("Rua A", { fetch: offline, enabled: true }),
    ).resolves.toBeNull();
    const limited = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 429 }));
    await expect(
      geocodeAddress("Rua A", { fetch: limited, enabled: true }),
    ).resolves.toBeNull();
  });

  it("never calls Nominatim when off (GEOCODING=off in the tests)", async () => {
    const fetch = vi.fn();
    await expect(geocodeAddress("Rua A", { fetch })).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
