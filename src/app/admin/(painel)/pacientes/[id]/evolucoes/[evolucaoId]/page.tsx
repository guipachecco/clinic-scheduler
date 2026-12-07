import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { moduleActive, requireAdmin } from "@/modules/auth/session";
import { NOTE_STATUS_LABELS } from "@/modules/clinical-notes/fields";
import {
  getNote,
  latestProcedure,
  recordNoteViewed,
  type NoteRecord,
} from "@/modules/clinical-notes/notes";
import { todayInClinic } from "@/modules/patients/fields";
import { getPatient } from "@/modules/patients/patients";
import { listActiveProfessionals } from "@/modules/professionals/professionals";

import { formatDate } from "../../../format";

import { AddendumForm } from "./addendum-form";
import { NoteForm } from "./note-form";

// No patient data in the title: it would reach the browser history.
export const metadata: Metadata = { title: "Evolução" };

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function NotePage({
  params,
}: {
  params: Promise<{ id: string; evolucaoId: string }>;
}) {
  const session = await requireAdmin();
  if (!moduleActive(session, "clinical")) notFound();
  const { clinicId, user, isRoot } = session;
  const { id: patientId, evolucaoId } = await params;
  const note = await getNote(clinicId, patientId, evolucaoId);
  if (!note) notFound();
  const patient = await getPatient(clinicId, patientId);
  if (!patient) notFound();
  await recordNoteViewed(clinicId, patientId, note.id, {
    userId: user.id,
    isRoot,
  });
  const editable = note.status === "draft" && !isRoot;

  let professionals: { id: string; name: string }[] = [];
  if (editable) {
    professionals = await listActiveProfessionals(clinicId);
    // The chosen one stays selectable, even if now inactive.
    if (!professionals.some((p) => p.id === note.professionalId)) {
      professionals.unshift({
        id: note.professionalId,
        name: `${note.professionalName} (inativa)`,
      });
    }
  }

  return (
    <div className="grid max-w-3xl min-w-0 gap-6">
      <header className="grid gap-2">
        <Link
          href={`/admin/pacientes/${patientId}` as Route}
          className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Voltar à ficha
        </Link>
        <p className="break-words text-muted-foreground">{patient.name}</p>
        <h1 className="font-heading text-3xl font-bold tracking-tight">
          Evolução
        </h1>
        <p className="text-muted-foreground">
          {NOTE_STATUS_LABELS[note.status]}
          {note.appointmentId ? (
            <>
              {" · "}
              <Link
                href={`/admin/agenda/${note.appointmentId}` as Route}
                className="underline underline-offset-4"
              >
                Ver o atendimento
              </Link>
            </>
          ) : (
            " · Avulsa"
          )}
        </p>
      </header>
      {editable ? (
        <NoteForm
          patientId={patientId}
          id={note.id}
          initial={{
            professionalId: note.professionalId,
            performedOn: note.performedOn,
            procedure: note.procedure,
            complication: note.complication,
            guidance: note.guidance,
            nextSteps: note.nextSteps,
            products: note.products,
          }}
          initialUpdatedAt={note.updatedAt.toISOString()}
          professionals={professionals}
          today={todayInClinic()}
          latestProcedure={await latestProcedure(clinicId, patientId)}
        />
      ) : (
        <NoteView note={note} canAddendum={!isRoot} patientId={patientId} />
      )}
    </div>
  );
}

const TEXTS = [
  ["procedure", "O que foi feito"],
  ["complication", "Intercorrência"],
  ["guidance", "Orientação"],
  ["nextSteps", "Próxima conduta"],
] as const;

// A completed note (or any note, for root): read only, with its addenda.
function NoteView({
  note,
  canAddendum,
  patientId,
}: {
  note: NoteRecord;
  canAddendum: boolean;
  patientId: string;
}) {
  return (
    <>
      <section className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm md:p-6">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Item label="Profissional">
            {note.professionalName}
            {note.professionalRegistration
              ? ` · ${note.professionalRegistration}`
              : ""}
          </Item>
          <Item label="Data">{formatDate(note.performedOn)}</Item>
        </dl>
        <dl className="grid gap-4">
          {TEXTS.map(([key, label]) => (
            <Item key={key} label={label}>
              {note[key] || "—"}
            </Item>
          ))}
          <Item label="Produtos e lotes">
            {note.products.length === 0 ? (
              "—"
            ) : (
              <ul className="grid gap-1">
                {note.products.map((product, index) => (
                  <li key={index}>
                    {[
                      product.name,
                      product.quantity === null
                        ? null
                        : `${product.quantity} un.`,
                      product.lot ? `lote ${product.lot}` : null,
                      product.expiry ? `validade ${product.expiry}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </li>
                ))}
              </ul>
            )}
          </Item>
        </dl>
        <p className="text-sm text-muted-foreground">
          {note.completedAt
            ? `Concluída em ${dateTime.format(note.completedAt)}. `
            : null}
          Registrado pela conta da clínica.
        </p>
      </section>
      {note.status === "completed" ? (
        <section
          aria-labelledby="adendos"
          className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm md:p-6"
        >
          <h2 id="adendos" className="font-heading text-lg font-bold">
            Adendos
          </h2>
          {note.addenda.length === 0 ? (
            <p className="text-muted-foreground">Nenhum adendo.</p>
          ) : (
            <ul className="grid gap-3">
              {note.addenda.map((addendum) => (
                <li key={addendum.id} className="grid gap-1 border-l-2 pl-3">
                  <span className="text-sm text-muted-foreground">
                    {dateTime.format(addendum.createdAt)}
                  </span>
                  <span className="break-words whitespace-pre-wrap">
                    {addendum.body}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {canAddendum ? (
            <AddendumForm patientId={patientId} id={note.id} />
          ) : null}
        </section>
      ) : null}
    </>
  );
}

function Item({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-1">
      <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="break-words whitespace-pre-wrap">{children}</dd>
    </div>
  );
}
