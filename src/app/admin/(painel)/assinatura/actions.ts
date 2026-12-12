"use server";

import { revalidatePath } from "next/cache";

import { logger } from "@/lib/logger";
import { requireAdmin } from "@/modules/auth/session";
import {
  cancelZemanaSubscription,
  reactivateZemanaSubscription,
} from "@/modules/billing/panel";

// Server Actions of "Assinatura" (the clinic's own Zemana subscription). They
// run even while the panel is read-only (READ_ONLY_ALLOWED). The clinic comes
// from the panel session, never from the browser.

export type SubscriptionActionResult = { ok: boolean; formError?: string };

export async function cancelSubscriptionAction(): Promise<SubscriptionActionResult> {
  const { clinicId } = await requireAdmin();
  try {
    if (!(await cancelZemanaSubscription(clinicId))) {
      return { ok: false, formError: "A assinatura já está cancelada." };
    }
  } catch (error) {
    logger.warn("cobranca: cancelamento falhou", {
      clinicId,
      error: error instanceof Error ? error.name : "unknown",
    });
    return {
      ok: false,
      formError: "Não foi possível cancelar agora. Tente de novo em instantes.",
    };
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function reactivateSubscriptionAction(): Promise<SubscriptionActionResult> {
  const { clinicId } = await requireAdmin();
  let ok = false;
  try {
    ok = await reactivateZemanaSubscription(clinicId);
  } catch (error) {
    logger.warn("cobranca: reativação falhou", {
      clinicId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
  revalidatePath("/admin", "layout");
  return ok
    ? { ok: true }
    : {
        ok: false,
        formError:
          "Não foi possível reativar agora. Tente de novo em instantes ou fale com a gente.",
      };
}
