import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { contrastRatio } from "@/modules/branding/contrast";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

function tokens(theme: "light" | "dark"): Record<string, string> {
  const block = css.match(
    theme === "light" ? /^:root\s*\{([^}]*)\}/m : /^\.dark\s*\{([^}]*)\}/m,
  );
  if (!block) throw new Error(`block not found: ${theme}`);
  return Object.fromEntries(
    [...block[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6});/g)].map((m) => [
      m[1],
      m[2].toLowerCase(),
    ]),
  );
}

const PAIRS = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["foreground", "muted"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["muted-foreground", "muted"],
  ["primary-text", "background"],
  ["primary-text", "card"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
] as const;

test.each(["light", "dark"] as const)(
  "tokens do tema %s passam AA",
  (theme) => {
    const t = tokens(theme);
    for (const [fg, bg] of PAIRS)
      expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
  },
);

test("escuro usa a noite roxa e o lilás", () => {
  const t = tokens("dark");
  expect(t.background).toBe("#120a2e");
  expect(t.card).toBe("#1d1440");
  expect(t.primary).toBe("#c9b6ff");
});

test("claro usa a lavanda", () =>
  expect(tokens("light").muted).toBe("#efe9ff"));
