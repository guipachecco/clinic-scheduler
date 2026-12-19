import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCalendar, MAX_BYTES, TIMEOUT_MS } from "./fetch-link";
import { checkLink } from "./link";

const OK = "webcal://p57-caldav.icloud.com/published/2/abc";
const ICS = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n";
const publicLookup = async () => ["17.250.1.1"];
const neverCalled = vi.fn(async () => {
  throw new Error("fetch must not be called");
}) as unknown as typeof fetch;

describe("checkLink", () => {
  it("turns webcal into https and recognises iCloud", () => {
    const r = checkLink(OK);
    expect(r).toMatchObject({ ok: true, source: "icloud" });
    if (r.ok)
      expect(r.url.href).toBe("https://p57-caldav.icloud.com/published/2/abc");
  });

  it("accepts Google's secret iCal address", () => {
    expect(
      checkLink(
        "https://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics",
      ),
    ).toMatchObject({ ok: true, source: "google" });
  });

  it("explains a Google page that is not the iCal address", () => {
    expect(checkLink("https://calendar.google.com/calendar/u/0/r")).toEqual({
      ok: false,
      reason: "google_page",
    });
  });

  it("refuses http, other schemes and garbage", () => {
    expect(checkLink("http://x.test/a.ics")).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(checkLink("file:///etc/passwd")).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(checkLink("not a link")).toEqual({ ok: false, reason: "invalid" });
  });

  it("says other for any other https host", () => {
    expect(checkLink(" https://example.com/a.ics ")).toMatchObject({
      ok: true,
      source: "other",
    });
  });
});

describe("fetchCalendar", () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    "127.0.0.1",
    "10.0.0.5",
    "192.168.1.1",
    "172.16.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "::1",
    "fc00::1",
    "::ffff:127.0.0.1",
    "0.0.0.0",
    "fe80::1",
    "garbage",
    "::7f00:1",
    "::ffff:7f00:1",
  ])("refuses %s", async (ip) =>
    expect(
      await fetchCalendar(OK, { lookup: async () => [ip], fetch: neverCalled }),
    ).toEqual({
      ok: false,
      reason: "private",
    }),
  );

  it.each([
    "https://[::1]/a.ics",
    "https://[::ffff:127.0.0.1]/a.ics",
    "https://[::7f00:1]/a.ics",
    "https://2130706433/a.ics",
    "https://127.1/a.ics",
  ])("refuses the literal address in %s without a lookup", async (link) => {
    // A lookup that lies: literal IPs must be judged as written, not resolved.
    const lookup = vi.fn(publicLookup);
    expect(await fetchCalendar(link, { lookup, fetch: neverCalled })).toEqual({
      ok: false,
      reason: "private",
    });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("refuses when any one of the addresses is private", async () => {
    expect(
      await fetchCalendar(OK, {
        lookup: async () => ["17.250.1.1", "10.0.0.1"],
        fetch: neverCalled,
      }),
    ).toEqual({ ok: false, reason: "private" });
  });

  it("returns invalid without looking anything up", async () => {
    const lookup = vi.fn(publicLookup);
    expect(
      await fetchCalendar("http://x.test/a.ics", {
        lookup,
        fetch: neverCalled,
      }),
    ).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("downloads a public calendar without following redirects automatically", async () => {
    const fetch = vi.fn(async () => new Response(ICS));
    expect(await fetchCalendar(OK, { lookup: publicLookup, fetch })).toEqual({
      ok: true,
      text: ICS,
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://p57-caldav.icloud.com/published/2/abc");
    expect(init.redirect).toBe("manual");
  });

  it("follows a redirect to a public address", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://p99-caldav.icloud.com/x" },
        }),
      )
      .mockResolvedValueOnce(new Response(ICS));
    expect(await fetchCalendar(OK, { lookup: publicLookup, fetch })).toEqual({
      ok: true,
      text: ICS,
    });
    expect(String(fetch.mock.calls[1][0])).toBe(
      "https://p99-caldav.icloud.com/x",
    );
  });

  it("refuses a redirect to a private address without requesting it", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 301,
        headers: { location: "https://internal.test/meta" },
      }),
    );
    const lookup = async (host: string) =>
      host === "internal.test" ? ["169.254.169.254"] : ["17.250.1.1"];
    expect(await fetchCalendar(OK, { lookup, fetch })).toEqual({
      ok: false,
      reason: "private",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up after too many redirects", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://a.test/loop" },
        }),
    );
    expect(await fetchCalendar(OK, { lookup: publicLookup, fetch })).toEqual({
      ok: false,
      reason: "unreachable",
    });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("stops reading past 2 MB", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled += 1;
        c.enqueue(new Uint8Array(512 * 1024));
        if (pulled > 100) c.close();
      },
    });
    const fetch = vi.fn(async () => new Response(body));
    expect(await fetchCalendar(OK, { lookup: publicLookup, fetch })).toEqual({
      ok: false,
      reason: "too_big",
    });
    expect(pulled * 512 * 1024).toBeLessThan(MAX_BYTES + 3 * 512 * 1024);
  });

  it("times out after 10 s", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(
      (_url: unknown, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          ),
        ),
    ) as unknown as typeof globalThis.fetch;
    const pending = fetchCalendar(OK, { lookup: publicLookup, fetch });
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    expect(await pending).toEqual({ ok: false, reason: "timeout" });
  });

  it("reports unreachable for network errors, lookup failures and HTTP errors", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(
      await fetchCalendar(OK, { lookup: publicLookup, fetch: down }),
    ).toEqual({
      ok: false,
      reason: "unreachable",
    });
    const noDns = async () => {
      throw new Error("ENOTFOUND");
    };
    expect(
      await fetchCalendar(OK, { lookup: noDns, fetch: neverCalled }),
    ).toEqual({
      ok: false,
      reason: "unreachable",
    });
    const notFound = vi.fn(async () => new Response("no", { status: 404 }));
    expect(
      await fetchCalendar(OK, { lookup: publicLookup, fetch: notFound }),
    ).toEqual({
      ok: false,
      reason: "unreachable",
    });
  });
});
