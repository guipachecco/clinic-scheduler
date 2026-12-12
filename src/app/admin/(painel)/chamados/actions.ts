"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { issuesToFieldErrors } from "@/modules/finance/fields";
import {
  getPanelContext,
  isWritable,
  READ_ONLY_ERROR,
} from "@/modules/auth/session";
import { createTicket } from "@/modules/support/tickets";

// The clinic's team opens a correction request for Zemana ("Chamados").

export type TicketResult = {
  ok: boolean;
  fieldErrors?: Record<string, string>;
  formError?: string;
};

const ERROR = "Não foi possível enviar. Tente novamente.";

const schema = z.object({
  kind: z.enum(["bug", "question", "idea"]),
  title: z
    .string()
    .trim()
    .min(3, "Conte em poucas palavras o que é.")
    .max(100, "No máximo 100 letras."),
  description: z
    .string()
    .trim()
    .min(10, "Explique um pouco mais, para a gente achar o problema.")
    .max(2000, "No máximo 2000 letras."),
  place: z.string().trim().max(60, "No máximo 60 letras."),
});

export async function openTicketAction(
  input: z.input<typeof schema>,
): Promise<TicketResult> {
  const ctx = await getPanelContext();
  if (!ctx)
    return { ok: false, formError: "Sua sessão terminou. Entre de novo." };
  if (!(await isWritable(ctx)))
    return { ok: false, formError: READ_ONLY_ERROR };
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  const { kind, title, description, place } = parsed.data;
  try {
    await createTicket(
      ctx.clinicId,
      { userId: ctx.user.id, name: ctx.user.name },
      { kind, title, description, place: place || null },
    );
  } catch {
    return { ok: false, formError: ERROR };
  }
  revalidatePath("/admin/chamados");
  return { ok: true };
}
