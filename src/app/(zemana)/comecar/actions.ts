"use server";

import { requestIp } from "@/modules/clients/session";
import {
  confirmSignup,
  SIGNUP_POLL_LIMIT,
  startSignup,
} from "@/modules/billing/signup";
import type { SignupInput } from "@/modules/billing/fields";
import { zemanaAsaasConfigured } from "@/modules/billing/zemana-asaas";
import { consumeRateLimit } from "@/modules/platform/rate-limit";

// Server Actions of the self-signup. Both are public: the draft id is a random
// uuid and everything is validated again in the billing module.

export async function startSignupAction(input: SignupInput) {
  if (!zemanaAsaasConfigured()) {
    return {
      ok: false as const,
      formError: "O cadastro está indisponível agora. Fale com a gente.",
    };
  }
  // No address: every such visitor shares one counter (see requestIp).
  return startSignup(input, (await requestIp()) ?? "sem-endereco");
}

// Called by the Pix screen every 5 s. An Asaas hiccup is not shown to her:
// the next call tries again. Past the per-draft limit it answers "pending"
// without asking Asaas (a public path to Zemana's key).
export async function pollSignupAction(
  draftId: string,
): Promise<"pending" | "done" | "refunded" | "not_found"> {
  try {
    if (
      !(await consumeRateLimit(`signup-poll:${draftId}`, SIGNUP_POLL_LIMIT))
    ) {
      return "pending";
    }
    return await confirmSignup(draftId);
  } catch {
    return "pending";
  }
}
