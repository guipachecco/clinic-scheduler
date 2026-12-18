import { normalizeBrPhone, normalizeName } from "@/modules/patients/fields";

const STOP_WORDS = new Set(["de", "da", "do", "e"]);
// Digits with optional space, hyphen, parentheses and a leading +.
const PHONE_CANDIDATE = /\+?\d[\d\s().-]{7,}\d/g;
// CPFs (formatted, or right after the word "cpf") must not be read as phones.
const CPF_TEXT = /\bcpf[\s:.-]*[\d.-]+|\d{3}\.\d{3}\.\d{3}-\d{2}/gi;

function words(text: string): string[] {
  return normalizeName(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w !== "" && !STOP_WORDS.has(w));
}

// Returns the first valid phone found and the text without it. A digit run
// that is too long is tried as its leading 10-13 digit prefixes.
function takePhone(text: string): { phone: string | null; rest: string } {
  const scan = text.replace(CPF_TEXT, (m) => "x".repeat(m.length));
  for (const match of scan.matchAll(PHONE_CANDIDATE)) {
    const total = match[0].replace(/\D/g, "").length;
    // Prefixes only for over-long runs; shorter ones must be valid whole.
    for (let n = Math.min(total, 13); n >= (total > 13 ? 10 : total); n--) {
      // End index (in the match) right after the n-th digit.
      let end = 0;
      for (let seen = 0; seen < n; end++) if (/\d/.test(match[0][end])) seen++;
      const phone = normalizeBrPhone(
        text.slice(match.index, match.index + end),
      );
      if (phone) {
        return {
          phone,
          rest: `${text.slice(0, match.index)} ${text.slice(match.index + end)}`,
        };
      }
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
  // Separators glued to words ("Joana:", "Joana/escova") split like loose ones.
  const title = fromTitle.rest.replace(/[-:/]/g, " ");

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
    .filter((t) => t !== "")
    .filter((t) => !chosen?.words.has(words(t)[0] ?? ""));
  const isStop = (t: string) => STOP_WORDS.has(normalizeName(t));
  while (tokens.length && isStop(tokens[0])) tokens.shift();
  while (tokens.length && isStop(tokens[tokens.length - 1])) tokens.pop();

  return { name: tokens.join(" "), phone, serviceId: chosen?.id ?? null };
}
