import { normalizeBrPhone, normalizeName } from "@/modules/patients/fields";

const STOP_WORDS = new Set(["de", "da", "do", "e"]);
// Digits with optional space, hyphen, parentheses and a leading +.
const PHONE_CANDIDATE = /\+?\d[\d\s().-]{7,}\d/g;

function words(text: string): string[] {
  return normalizeName(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w !== "" && !STOP_WORDS.has(w));
}

// Returns the first valid phone found and the text without it.
function takePhone(text: string): { phone: string | null; rest: string } {
  for (const match of text.matchAll(PHONE_CANDIDATE)) {
    const digits = match[0].replace(/\D/g, "").length;
    const phone =
      digits >= 10 && digits <= 13 ? normalizeBrPhone(match[0]) : null;
    if (phone) {
      return { phone, rest: text.replace(match[0], " ") };
    }
  }
  return { phone: null, rest: text };
}

export function readTitle(
  summary: string,
  description: string,
  services: { id: string; name: string }[],
): { name: string; phone: string | null; serviceId: string | null } {
  const fromTitle = takePhone(summary);
  const phone = fromTitle.phone ?? takePhone(description).phone;
  const title = fromTitle.rest;

  // Best service by shared words; a tie or no overlap means no service.
  const titleWords = new Set(words(title));
  let best: { id: string; words: Set<string> } | null = null;
  let bestScore = 0;
  let tied = false;
  for (const service of services) {
    const serviceWords = new Set(words(service.name));
    const score = [...serviceWords].filter((w) => titleWords.has(w)).length;
    if (score > bestScore) {
      best = { id: service.id, words: serviceWords };
      bestScore = score;
      tied = false;
    } else if (score === bestScore && score > 0) {
      tied = true;
    }
  }
  const chosen = tied ? null : best;

  // Name = leftover tokens in their original spelling.
  const tokens = title
    .split(/\s+/)
    .filter((t) => t !== "" && !/^[-:/]+$/.test(t))
    .filter((t) => !chosen?.words.has(words(t)[0] ?? ""));
  const isStop = (t: string) => STOP_WORDS.has(normalizeName(t));
  while (tokens.length && isStop(tokens[0])) tokens.shift();
  while (tokens.length && isStop(tokens[tokens.length - 1])) tokens.pop();

  return { name: tokens.join(" "), phone, serviceId: chosen?.id ?? null };
}
