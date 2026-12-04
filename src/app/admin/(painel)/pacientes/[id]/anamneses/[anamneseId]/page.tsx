import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  getAnamnesis,
  recordAnamnesisViewed,
} from "@/modules/anamnesis/anamnesis";
import { getLink } from "@/modules/anamnesis/links";
import { isClinicalTemplate } from "@/modules/anamnesis/template";
import { requireAdmin } from "@/modules/auth/session";
import { todayInClinic } from "@/modules/patients/fields";
import { getPatient } from "@/modules/patients/patients";

import { LinkPanel } from "../link-panel";

import { AnamnesisForm } from "./anamnesis-form";

// No patient data in the title: it would reach the browser history.
export const metadata: Metadata = { title: "Anamnese" };

const dateOf = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
});

const timeOf = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

async function linkState(clinicId: string, id: string): Promise<string> {
  const { state, expiresAt } = await getLink(clinicId, id);
  if (state === "active" && expiresAt) {
    return `Link ativo até ${dateOf.format(expiresAt)}`;
  }
  if (state === "locked") return "Link travado por erros";
  if (state === "cancelled") return "Link cancelado";
  return "Link vencido";
}

export default async function AnamnesisPage({
  params,
}: {
  params: Promise<{ id: string; anamneseId: string }>;
}) {
  const { clinicId, user, isRoot } = await requireAdmin();
  const { id: patientId, anamneseId } = await params;
  const anamnesis = await getAnamnesis(clinicId, patientId, anamneseId);
  if (!anamnesis) notFound();
  const patient = await getPatient(clinicId, patientId);
  if (!patient) notFound();
  const clinical = isClinicalTemplate(anamnesis.template.id);
  await recordAnamnesisViewed(clinicId, patientId, anamnesis.id, {
    userId: user.id,
    isRoot,
  });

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
          {anamnesis.template.title}
        </h1>
        {anamnesis.submittedAt ? (
          <p className="text-muted-foreground">
            A paciente respondeu em {dateOf.format(anamnesis.submittedAt)} às{" "}
            {timeOf.format(anamnesis.submittedAt)}
          </p>
        ) : null}
      </header>
      {anamnesis.status === "awaiting_patient" ? (
        <LinkPanel
          patientId={patientId}
          id={anamnesis.id}
          state={await linkState(clinicId, anamnesis.id)}
          readOnly={isRoot}
        />
      ) : (
        <AnamnesisForm
          patientId={patientId}
          id={anamnesis.id}
          template={anamnesis.template}
          initialAnswers={anamnesis.answers}
          initialTakenOn={anamnesis.takenOn}
          initialStatus={anamnesis.status}
          initialUpdatedAt={anamnesis.updatedAt.toISOString()}
          today={todayInClinic()}
          clinical={clinical}
          isRoot={isRoot}
        />
      )}
    </div>
  );
}
