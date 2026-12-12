import "server-only";

import { createHmac } from "node:crypto";

import { env } from "@/lib/env";

// The full CPF/CNPJ is never stored: only this keyed hash, so the number
// cannot be found back from it without the server's secret.
export function hashCpfCnpj(digits: string): string {
  const secret = env.ZEMANA_BILLING_SECRET;
  if (secret === undefined) throw new Error("ZEMANA_BILLING_SECRET ausente.");
  return createHmac("sha256", secret).update(digits).digest("hex");
}
