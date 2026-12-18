import "server-only";

import { promises as dns } from "node:dns";
import { BlockList, isIP } from "node:net";

import { checkLink, type LinkReason } from "./link";

export const MAX_BYTES = 2 * 1024 * 1024;
export const TIMEOUT_MS = 10_000;
export const MAX_REDIRECTS = 3;

// Private, local, CGNAT, link-local (cloud metadata), multicast and reserved ranges.
const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  blocked.addSubnet(net, bits, "ipv4");
}
for (const [net, bits] of [
  ["::", 96], // ::, ::1 and IPv4-compatible (::7f00:1)
  // No ::ffff:0:0/96 rule: BlockList checks IPv4-mapped addresses against the IPv4 rules itself.
  ["64:ff9b::", 96], // NAT64 can reach IPv4 private ranges
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(net, bits, "ipv6");
}

function isPrivate(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return blocked.check(ip, "ipv4");
  if (family === 6) return blocked.check(ip, "ipv6");
  return true; // anything we cannot parse is refused
}

async function systemLookup(host: string): Promise<string[]> {
  const found = await dns.lookup(host, { all: true, verbatim: true });
  return found.map((a) => a.address);
}

type Result = { ok: true; text: string } | { ok: false; reason: LinkReason };

export async function fetchCalendar(
  raw: string,
  deps: {
    lookup?: (host: string) => Promise<string[]>;
    fetch?: typeof fetch;
  } = {},
): Promise<Result> {
  const lookup = deps.lookup ?? systemLookup;
  const doFetch = deps.fetch ?? fetch;
  // One budget for every hop and the body. setTimeout (not AbortSignal.timeout) so fake timers drive it.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let next = raw;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const checked = checkLink(next);
      if (!checked.ok) return checked;
      const { url } = checked;

      // shortcut: lookup and connect are separate, so a DNS rebind between them is possible; upgrade to a pinned-IP agent if this is ever abused.
      // URL already normalised literals (127.1 -> 127.0.0.1); judge them as written.
      const host = url.hostname.replace(/^\[|\]$/g, "");
      let addresses: string[];
      try {
        addresses = isIP(host) ? [host] : await lookup(host);
      } catch {
        return { ok: false, reason: "unreachable" };
      }
      if (addresses.length === 0 || addresses.some(isPrivate))
        return { ok: false, reason: "private" };

      const res = await doFetch(url, {
        redirect: "manual",
        signal: controller.signal,
      });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel();
        next = new URL(location, url).href;
        continue;
      }
      if (!res.ok || !res.body) {
        await res.body?.cancel();
        return { ok: false, reason: "unreachable" };
      }
      return await readCapped(res.body);
    }
    return { ok: false, reason: "unreachable" };
  } catch {
    return {
      ok: false,
      reason: controller.signal.aborted ? "timeout" : "unreachable",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function readCapped(body: ReadableStream<Uint8Array>): Promise<Result> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return { ok: false, reason: "too_big" };
    }
    chunks.push(value);
  }
  return { ok: true, text: new TextDecoder().decode(Buffer.concat(chunks)) };
}
