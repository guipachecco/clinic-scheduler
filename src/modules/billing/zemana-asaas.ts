import "server-only";

import { env } from "@/lib/env";

// Zemana's own Asaas account (self-signup and monthly subscription). The env
// schema guarantees the three variables are set together or not at all.

export function zemanaAsaasConfigured(): boolean {
  return env.ZEMANA_ASAAS_API_KEY !== undefined;
}

// New accounts by the site itself; existing subscriptions do not depend on it.
export function signupOpen(): boolean {
  return zemanaAsaasConfigured() && env.ZEMANA_SIGNUP === "on";
}

export function zemanaApiKey(): string {
  const key = env.ZEMANA_ASAAS_API_KEY;
  if (key === undefined) throw new Error("Asaas da Zemana não configurada.");
  return key;
}
