"use server";

import { revalidatePath } from "next/cache";

import { planFromParam } from "@/app/landing/pricing";
import { logger } from "@/lib/logger";
import {
  isWritable,
  READ_ONLY_ERROR,
  requireAdmin,
} from "@/modules/auth/session";
import {
  cancelZemanaSubscription,
  reactivateZemanaSubscription,
} from "@/modules/billing/panel";
import {
  changePlan,
  type PlanChangeResult,
} from "@/modules/billing/plan-change";

// Server Actions of "Assinatura" (the clinic's own Zemana subscription).
// Cancelling and reactivating run even while the panel is read-only
// (READ_ONLY_ALLOWED); changing the plan needs the payments up to date. The clinic comes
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

const CHANGE_FAILED =
  "Não foi possível trocar de plano agora. Tente de novo em instantes.";

const CHANGE_REFUSED: Record<
  Extract<PlanChangeResult, { ok: false }>["reason"],
  string
> = {
  no_subscription: CHANGE_FAILED,
  not_up_to_date: "Pague a mensalidade em aberto antes de trocar de plano.",
  already_paid:
    "Sua próxima mudança de plano já está paga. Depois que ela valer, você pode trocar de novo.",
  same_plan: "Este já é o seu plano.",
  team: "Deixe só uma profissional ativa na Equipe antes de mudar para o Vírgula.",
};

// Asking for the current plan gives up a smaller one already scheduled.
export async function changePlanAction(
  plan: string,
): Promise<SubscriptionActionResult> {
  const session = await requireAdmin();
  if (!(await isWritable(session))) {
    return { ok: false, formError: READ_ONLY_ERROR };
  }
  const to = planFromParam(plan);
  if (!to) return { ok: false, formError: CHANGE_FAILED };
  const { clinicId, user } = session;
  let result: PlanChangeResult;
  try {
    result = await changePlan(clinicId, to, user.id);
  } catch (error) {
    logger.warn("cobranca: troca de plano falhou", {
      clinicId,
      error: error instanceof Error ? error.name : "unknown",
    });
    return { ok: false, formError: CHANGE_FAILED };
  }
  if (!result.ok) {
    return { ok: false, formError: CHANGE_REFUSED[result.reason] };
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
