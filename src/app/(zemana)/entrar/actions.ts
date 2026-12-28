"use server";

import type { SignupResult } from "@/app/[slug]/cadastro/actions";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { createClientAccount } from "@/modules/clients/accounts";
import { ZEMANA_CONFIRM_CALLBACK } from "@/modules/clients/auth-emails";
import { fieldErrorsOf, zemanaSignupSchema } from "@/modules/clients/forms";
import { requestIp } from "@/modules/clients/session";

// A client account with no clinic yet (role client, limited per IP by
// createClientAccount), then the confirmation e-mail. Each clinic she picks
// later gets its own record (completeRegistration).
export async function signUpOnZemana(input: unknown): Promise<SignupResult> {
  const parsed = zemanaSignupSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  }
  try {
    const account = await createClientAccount({
      ...parsed.data,
      clinicSlug: null,
      ip: await requestIp(),
    });
    if (!account.ok) return { ok: false, fieldErrors: account.fieldErrors };
  } catch (error) {
    logger.error("client signup failed", { error });
    return {
      ok: false,
      fieldErrors: { form: "Não foi possível criar a conta. Tente novamente." },
    };
  }
  try {
    await auth.api.sendVerificationEmail({
      body: { email: parsed.data.email, callbackURL: ZEMANA_CONFIRM_CALLBACK },
    });
  } catch (error) {
    logger.error("verification e-mail failed after signup", { error });
  }
  return { ok: true };
}
