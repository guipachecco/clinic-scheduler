"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { requireRoot } from "@/modules/auth/session";
import { logRootAction } from "@/modules/platform/root-audit";
import { answerTicket } from "@/modules/support/tickets";

// Root only: moves a clinic's ticket along and writes the answer she reads.

const schema = z.object({
  id: z.uuid(),
  status: z.enum(["open", "doing", "done"]),
  reply: z.string().trim().max(2000),
});

export async function answerTicketAction(
  input: z.input<typeof schema>,
): Promise<{ ok: boolean; formError?: string }> {
  const session = await requireRoot();
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return { ok: false, formError: "A resposta tem no máximo 2000 letras." };
  const { id, status, reply } = parsed.data;
  let clinicId: string | null;
  try {
    clinicId = await answerTicket(id, { status, reply: reply || null });
  } catch {
    return {
      ok: false,
      formError: "Não foi possível salvar. Tente novamente.",
    };
  }
  if (!clinicId) return { ok: false, formError: "Chamado não encontrado." };
  await logRootAction({
    userId: session.user.id,
    action: "ticket.answered",
    entityType: "support_ticket",
    entityId: id,
    changes: { status, replied: Boolean(reply) },
  });
  revalidatePath("/admin/suporte");
  revalidatePath("/admin/chamados");
  return { ok: true };
}
