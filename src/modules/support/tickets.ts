import "server-only";

import { count, desc, eq, ne } from "drizzle-orm";

import { inClinic, platformDb } from "@/db/client";
import { clinics, supportTickets } from "@/db/schema";

// Correction requests ("Chamados"): a clinic's team opens them from the
// panel (app_panel, inside her clinic); root answers them (app_platform).

export type TicketKind = "bug" | "question" | "idea";
export type TicketStatus = "open" | "doing" | "done";

export const TICKET_KIND_LABEL: Record<TicketKind, string> = {
  bug: "Algo errado",
  question: "Dúvida",
  idea: "Sugestão",
};

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  open: "Aberto",
  doing: "Em andamento",
  done: "Resolvido",
};

export async function createTicket(
  clinicId: string,
  author: { userId: string; name: string },
  input: {
    kind: TicketKind;
    title: string;
    description: string;
    place: string | null;
  },
) {
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .insert(supportTickets)
      .values({
        clinicId,
        createdByUserId: author.userId,
        authorName: author.name,
        ...input,
      })
      .returning({ id: supportTickets.id }),
  );
  return row!.id;
}

export async function listClinicTickets(clinicId: string) {
  return inClinic(clinicId, (tx) =>
    tx
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.clinicId, clinicId))
      .orderBy(desc(supportTickets.createdAt)),
  );
}

export async function listAllTickets() {
  return platformDb
    .select({
      ticket: supportTickets,
      clinicName: clinics.name,
    })
    .from(supportTickets)
    .innerJoin(clinics, eq(clinics.id, supportTickets.clinicId))
    .orderBy(desc(supportTickets.createdAt));
}

export async function countUnresolvedTickets(): Promise<number> {
  const [row] = await platformDb
    .select({ total: count() })
    .from(supportTickets)
    .where(ne(supportTickets.status, "done"));
  return row?.total ?? 0;
}

// Root's answer: the new status and, when given, the reply she will read.
export async function answerTicket(
  id: string,
  input: { status: TicketStatus; reply: string | null },
) {
  const [row] = await platformDb
    .update(supportTickets)
    .set({
      status: input.status,
      ...(input.reply ? { reply: input.reply, repliedAt: new Date() } : {}),
      updatedAt: new Date(),
    })
    .where(eq(supportTickets.id, id))
    .returning({ clinicId: supportTickets.clinicId });
  return row?.clinicId ?? null;
}
