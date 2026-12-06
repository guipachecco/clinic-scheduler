import type { Route } from "next";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { requireAdmin } from "@/modules/auth/session";
import { NOTE_STATUS_LABELS } from "@/modules/clinical-notes/fields";
import { listNotes } from "@/modules/clinical-notes/notes";

import { formatDate } from "../format";

import { OpenNoteButton } from "./evolucoes/open-note-button";

// The patient's session notes, newest first. Renders nothing while the
// clinical module is off. Only dates, status and professional: no clinical
// text here.
export async function Evolucoes({ patientId }: { patientId: string }) {
  const { clinicId, isRoot } = await requireAdmin();
  const items = await listNotes(clinicId, patientId);
  if (!items) return null;

  return (
    <section aria-labelledby="evolucoes" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="evolucoes" className="font-heading text-lg font-bold">
          Evoluções
        </h2>
        {isRoot ? null : (
          <OpenNoteButton label="Nova evolução avulsa" target={{ patientId }} />
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground">Nenhuma evolução ainda.</p>
      ) : (
        <ul aria-labelledby="evolucoes" className="grid gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={
                  `/admin/pacientes/${patientId}/evolucoes/${item.id}` as Route
                }
                className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border bg-card px-4 py-3 hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="font-heading text-base font-bold">
                  {formatDate(item.performedOn)}
                </span>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-xs font-bold",
                    item.status === "completed"
                      ? "bg-primary text-primary-foreground"
                      : "bg-brand-accent text-brand-accent-foreground",
                  )}
                >
                  {NOTE_STATUS_LABELS[item.status]}
                </span>
                <span className="text-sm">{item.professionalName}</span>
                {item.appointmentId ? null : (
                  <span className="text-sm text-muted-foreground">Avulsa</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
