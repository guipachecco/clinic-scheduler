import { DateTime } from "luxon";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { requireRoot } from "@/modules/auth/session";
import {
  listAllTickets,
  TICKET_KIND_LABEL,
  type TicketKind,
  type TicketStatus,
} from "@/modules/support/tickets";

import { TicketStatusBadge } from "../../ticket-status-badge";
import { AnswerForm } from "./answer-form";

export const metadata: Metadata = { title: "Suporte" };

const ZONE = "America/Sao_Paulo";
const when = (date: Date) =>
  DateTime.fromJSDate(date).setZone(ZONE).toFormat("dd/MM/yyyy 'às' HH:mm");
const ORDER: Record<TicketStatus, number> = { open: 0, doing: 1, done: 2 };

// Root only: every correction request the clinics opened, unresolved first,
// with the answer form on each.
export default async function SupportPage() {
  await requireRoot();
  const rows = (await listAllTickets()).sort(
    (a, b) =>
      ORDER[a.ticket.status as TicketStatus] -
      ORDER[b.ticket.status as TicketStatus],
  );
  const open = rows.filter((r) => r.ticket.status !== "done").length;

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Suporte"
        eyebrow={
          open === 0
            ? "Nenhum chamado esperando"
            : `${open} ${open === 1 ? "chamado esperando" : "chamados esperando"} você`
        }
      />
      {rows.length === 0 ? (
        <p className="rounded-[1.5rem] border bg-card p-5 text-sm text-muted-foreground">
          Nenhuma clínica abriu chamado ainda. Elas abrem pelo menu Chamados do
          painel.
        </p>
      ) : (
        <ul className="grid gap-3">
          {rows.map(({ ticket: t, clinicName }) => (
            <li
              key={t.id}
              className="grid gap-3 rounded-[1.5rem] border bg-card p-5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <TicketStatusBadge status={t.status as TicketStatus} />
                <span className="text-xs font-semibold text-muted-foreground">
                  {TICKET_KIND_LABEL[t.kind as TicketKind]} · {clinicName} ·{" "}
                  {t.authorName} · {when(t.createdAt)}
                  {t.place ? ` · ${t.place}` : ""}
                </span>
              </div>
              <div className="grid gap-1">
                <p className="font-bold break-words">{t.title}</p>
                <p className="text-sm break-words whitespace-pre-line">
                  {t.description}
                </p>
              </div>
              <AnswerForm
                id={t.id}
                status={t.status as TicketStatus}
                reply={t.reply}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
