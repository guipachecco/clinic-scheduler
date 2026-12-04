import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CLINIC_MODULES, DEFAULT_CLINIC_MODULES } from "./modules";

// The default and the CHECK of clinics.modules are written out in the schema
// and in the migrations: the default in 0027, the CHECK (with every module)
// in the latest one that changed it.
const root = process.cwd();
const schema = readFileSync(join(root, "src/db/schema/clinic.ts"), "utf8");
const defaultMigration = readFileSync(
  join(root, "drizzle/0027_clinic_modules.sql"),
  "utf8",
);
const checkMigration = readFileSync(
  join(root, "drizzle/0048_clinical_anamnesis.sql"),
  "utf8",
);

const asDefault = `{${DEFAULT_CLINIC_MODULES.join(",")}}`;
const asCheck = `ARRAY[${CLINIC_MODULES.map((key) => `'${key}'`).join(", ")}]::text[]`;

describe("clinics.modules default and check", () => {
  it("the schema matches the module lists", () => {
    expect(schema).toContain(`'${asDefault}'`);
    expect(schema).toContain(asCheck);
  });

  it("the migrations match the module lists", () => {
    expect(defaultMigration).toContain(`DEFAULT '${asDefault}'`);
    expect(checkMigration).toContain(asCheck);
  });
});
