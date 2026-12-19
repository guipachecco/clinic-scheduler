// Checks a pasted calendar link. No server imports: the browser screen uses it too.

export type LinkReason =
  "invalid" | "google_page" | "private" | "too_big" | "timeout" | "unreachable";

export function checkLink(
  raw: string,
):
  | { ok: true; url: URL; source: "icloud" | "google" | "other" }
  | { ok: false; reason: "invalid" | "google_page" } {
  let text = raw.trim();
  // URL won't switch a non-special scheme (webcal) to https, so rewrite the text.
  if (/^webcal:/i.test(text)) text = `https:${text.slice("webcal:".length)}`;
  // try/catch, not URL.canParse: canParse needs Safari 17 and this runs in the browser.
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (url.protocol !== "https:" || !url.hostname)
    return { ok: false, reason: "invalid" };
  const host = url.hostname.toLowerCase();
  if (host === "calendar.google.com") {
    return url.pathname.includes("/ical/")
      ? { ok: true, url, source: "google" }
      : { ok: false, reason: "google_page" };
  }
  const icloud = host === "icloud.com" || host.endsWith(".icloud.com");
  return { ok: true, url, source: icloud ? "icloud" : "other" };
}
