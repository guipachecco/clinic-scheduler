import { DateTime } from "luxon";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { requireAdmin } from "@/modules/auth/session";
import {
  listClinicTickets,
  TICKET_KIND_LABEL,
  type TicketKind,
  type TicketStatus,
} from "@/modules/support/tickets";

import { TicketStatusBadge } from "../../ticket-status-badge";
import { TicketForm } from "./ticket-form";

export const metadata: Metadata = { title: "Chamados" };

const ZONE = "America/Sao_Paulo";
const when = (date: Date) =>
  DateTime.fromJSDate(date).setZone(ZONE).toFormat("dd/MM/yyyy 'às' HH:mm");

// The clinic's team asks Zemana to fix something (or asks a question) and
// follows the answer here.
export default async function TicketsPage() {
  const session = await requireAdmin();
  const tickets = await listClinicTickets(session.clinicId);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Chamados"
        eyebrow="Achou algo errado? Conte para a Zemana"
      />
      <SectionCard
        id="novo-chamado"
        title="Abrir um chamado"
        icon="chat"
        description="A equipe da Zemana lê todos e responde por aqui."
      >
        <TicketForm />
      </SectionCard>
      <SectionCard id="meus-chamados" title="Seus chamados" icon="clock">
        {tickets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum chamado ainda.</p>
        ) : (
          <ul className="grid gap-3">
            {tickets.map((t) => (
              <li key={t.id} className="grid gap-2 rounded-xl border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <TicketStatusBadge status={t.status as TicketStatus} />
                  <span className="text-xs font-semibold text-muted-foreground">
                    {TICKET_KIND_LABEL[t.kind as TicketKind]} ·{" "}
                    {when(t.createdAt)}
                    {t.place ? ` · ${t.place}` : ""}
                  </span>
                </div>
                <p className="font-semibold break-words">{t.title}</p>
                <p className="text-sm break-words whitespace-pre-line text-muted-foreground">
                  {t.description}
                </p>
                {t.reply ? (
                  <div className="grid gap-1 rounded-xl bg-primary/8 p-3 text-sm">
                    <p className="text-xs font-bold text-primary-text">
                      Resposta da Zemana
                      {t.repliedAt ? ` · ${when(t.repliedAt)}` : ""}
                    </p>
                    <p className="break-words whitespace-pre-line">{t.reply}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
