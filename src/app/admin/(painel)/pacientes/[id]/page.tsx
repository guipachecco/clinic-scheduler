import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Avatar, clientPhotoSrc } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { availableTemplates } from "@/modules/anamnesis/template";
import { moduleActive, requireAdmin } from "@/modules/auth/session";
import {
  ageOn,
  formatStoredCpf,
  formatStoredPhone,
  isMinor,
  todayInClinic,
  type PatientFormInput,
} from "@/modules/patients/fields";
import { listPendingLinks } from "@/modules/patients/links";
import { getPatient } from "@/modules/patients/patients";

import { formatDate } from "../format";
import { PatientForm } from "../patient-form";
import { PendingLinkNotice } from "../pending-link-notice";

import { Anamneses } from "./anamneses";
import { AnonymizeForm } from "./anonymize-form";
import { AppointmentHistory } from "./appointment-history";
import { Evolucoes } from "./evolucoes";
import { HealthAlerts } from "./health-alerts";
import { PatientFinance } from "./patient-finance";
import { PatientLoyalty } from "./patient-loyalty";
import { Timeline, timelineFilterOf } from "./timeline";

// No patient data in the title: it would reach the browser history.
export const metadata: Metadata = { title: "Paciente" };

export default async function PatientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ linha?: string | string[] }>;
}) {
  const session = await requireAdmin();
  const { clinicId, clinic } = session;
  // Optional modules: their blocks leave the page while off.
  const financeOn = moduleActive(session, "finance");
  const loyaltyOn = moduleActive(session, "loyalty");
  const clinicalOn = moduleActive(session, "clinical");
  const hasAnamnesis = availableTemplates(clinic).length > 0;
  const { id } = await params;
  const patient = await getPatient(clinicId, id);
  if (!patient) notFound();

  if (patient.anonymizedAt) {
    const anonymizedOn = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(patient.anonymizedAt);
    return (
      <div className="grid max-w-3xl gap-6">
        <h1 className="font-heading text-2xl font-bold tracking-tight md:text-3xl">
          {patient.name}
        </h1>
        <p
          role="status"
          className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          Dados pessoais apagados em {anonymizedOn} a pedido do titular (LGPD).
          O histórico de agendamentos é mantido.
          {hasAnamnesis ? " As anamneses foram apagadas." : null}
        </p>
        <AppointmentHistory patientId={patient.id} canSchedule={false} />
        {financeOn ? (
          <PatientFinance patientId={patient.id} canQuote={false} />
        ) : null}
        <Button asChild variant="outline" className="w-fit">
          <Link href="/admin/pacientes">Voltar à lista</Link>
        </Button>
      </div>
    );
  }

  const pendingLinks = (await listPendingLinks(clinicId)).filter(
    (link) => link.existingId === patient.id,
  );
  const today = todayInClinic();
  const defaults: PatientFormInput = {
    name: patient.name,
    nickname: patient.nickname ?? "",
    cpf: formatStoredCpf(patient.cpf),
    rg: patient.rg ?? "",
    phone: formatStoredPhone(patient.phone),
    landlinePhone: formatStoredPhone(patient.landlinePhone),
    email: patient.email ?? "",
    birthDate: patient.birthDate ?? "",
    gender: patient.gender ?? "",
    referralSource: patient.referralSource ?? "",
    referredBy: patient.referredBy ?? "",
    notes: patient.notes ?? "",
    noReturnContact: patient.noReturnContact,
  };

  return (
    <div className="grid max-w-3xl gap-8">
      <header className="grid gap-3">
        <div className="flex items-center gap-4">
          <Avatar
            name={patient.name}
            seed={patient.id}
            src={patient.photoId ? clientPhotoSrc(patient.photoId) : null}
            className="size-14 text-lg"
          />
          <div className="grid min-w-0 gap-0.5">
            <h1 className="font-heading text-2xl font-bold tracking-tight break-words md:text-3xl">
              {patient.name}
            </h1>
            {patient.nickname ? (
              <p className="text-muted-foreground">
                Apelido: {patient.nickname}
              </p>
            ) : null}
          </div>
        </div>
        {patient.phone ? null : <Badge variant="secondary">sem telefone</Badge>}
        {patient.birthDate ? (
          <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
            <span>
              {ageOn(patient.birthDate, today)} anos (
              {formatDate(patient.birthDate)})
            </span>
            {isMinor(patient.birthDate, today) ? (
              <span className="rounded-full bg-highlight px-3 py-1 text-sm font-semibold text-highlight-foreground">
                Menor de idade
              </span>
            ) : null}
          </p>
        ) : (
          <p
            role="status"
            className="w-fit rounded-lg bg-highlight px-3 py-2 text-sm font-semibold text-highlight-foreground"
          >
            Cadastro incompleto: falta a data de nascimento.
          </p>
        )}
      </header>

      <HealthAlerts patientId={patient.id} />

      {pendingLinks.map((link) => (
        <PendingLinkNotice
          key={link.provisionalId}
          link={link}
          showExisting={false}
        />
      ))}

      <section
        aria-labelledby="dados"
        className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm md:p-6"
      >
        <h2 id="dados" className="font-heading text-lg font-bold">
          Dados do cadastro
        </h2>
        <PatientForm mode="edit" id={patient.id} defaults={defaults} />
      </section>

      {hasAnamnesis ? <Anamneses patientId={patient.id} /> : null}
      {clinicalOn ? <Evolucoes patientId={patient.id} /> : null}
      {clinicalOn ? (
        <Timeline
          patientId={patient.id}
          filter={timelineFilterOf((await searchParams).linha)}
        />
      ) : null}
      <AppointmentHistory patientId={patient.id} canSchedule />
      {financeOn ? <PatientFinance patientId={patient.id} canQuote /> : null}
      {loyaltyOn ? <PatientLoyalty patientId={patient.id} /> : null}

      <details className="rounded-2xl border border-dashed p-4 md:p-6">
        <summary className="flex h-11 cursor-pointer items-center rounded-md text-sm font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          Anonimizar paciente (LGPD)
        </summary>
        <div className="mt-4 grid gap-4">
          <p className="text-sm text-muted-foreground">
            Use somente quando o próprio paciente pedir a exclusão dos seus
            dados (pedido do titular, LGPD).
          </p>
          <AnonymizeForm id={patient.id} />
        </div>
      </details>
    </div>
  );
}
