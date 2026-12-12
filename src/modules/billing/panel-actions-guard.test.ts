import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { READ_ONLY_ALLOWED } from "./rules";

// Every exported Server Action of the panel either passes through the
// read-only guard (requireWritable / isWritable) or is listed, by
// "<file>:<function>", in READ_ONLY_ALLOWED. A new writing action without the
// guard fails here.

const PANEL = path.join(process.cwd(), "src", "app", "admin", "(painel)");

function actionFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return actionFiles(full);
    return entry.name === "actions.ts" ? [full] : [];
  });
}

// Prettier puts a top-level function's closing brace alone at column 0.
function exportedActions(source: string) {
  return [...source.matchAll(/^export async function (\w+)/gm)].map((m) => {
    const end = source.indexOf("\n}", m.index);
    return { name: m[1]!, body: source.slice(m.index, end) };
  });
}

const files = actionFiles(PANEL).map((file) => ({
  rel: path.relative(PANEL, file).split(path.sep).join("/"),
  source: readFileSync(file, "utf8"),
}));

describe("panel actions and the read-only guard", () => {
  it("finds the panel actions", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it("declares actions only as export async function", () => {
    const other = files.filter(({ source }) =>
      /^export (const|let|default)\b/m.test(source),
    );
    expect(other.map((f) => f.rel)).toEqual([]);
  });

  it("guards every action that is not explicitly allowed", () => {
    const unguarded = files.flatMap(({ rel, source }) =>
      exportedActions(source)
        .filter(({ name, body }) => {
          const guarded = /\b(requireWritable|isWritable)\(/.test(body);
          return !guarded && !READ_ONLY_ALLOWED.has(`${rel}:${name}`);
        })
        .map(({ name }) => `${rel}:${name}`),
    );
    expect(unguarded).toEqual([]);
  });

  it("lists only actions that exist", () => {
    const all = new Set(
      files.flatMap(({ rel, source }) =>
        exportedActions(source).map(({ name }) => `${rel}:${name}`),
      ),
    );
    expect([...READ_ONLY_ALLOWED].filter((key) => !all.has(key))).toEqual([]);
  });
});
