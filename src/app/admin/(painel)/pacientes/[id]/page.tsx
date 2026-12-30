import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { availableTemplates } from "@/modules/anamnesis/template";
import { listPatientAppointments } from "@/modules/appointments/appointments";
import { moduleActive, requireAdmin } from "@/modules/auth/session";
import { getPatientLoyalty } from "@/modules/clinic-page/panel";
import { listSales } from "@/modules/finance/sales";
import { listPendingLinks } from "@/modules/patients/links";
import { getPatient } from "@/modules/patients/patients";

import { PendingLinkNotice } from "../pending-link-notice";

import { Anamneses } from "./anamneses";
import { AppointmentHistory } from "./appointment-history";
import { Evolucoes } from "./evolucoes";
import { HealthAlerts } from "./health-alerts";
import { PatientFinance } from "./patient-finance";
import { LoyaltyPrize } from "./patient-loyalty";
import { ProfileCard } from "./profile-card";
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
  const [{ upcoming, past }, sales] = await Promise.all([
    listPatientAppointments(clinicId, patient.id),
    financeOn ? listSales(clinicId, { patientId: patient.id }) : [],
  ]);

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
        <AppointmentHistory upcoming={upcoming} past={past} />
        {financeOn ? (
          <PatientFinance
            patientId={patient.id}
            sales={sales}
            canQuote={false}
          />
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
  const loyalty = loyaltyOn
    ? await getPatientLoyalty(clinicId, patient.id)
    : null;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-8">
      <div className="lg:sticky lg:top-8">
        <ProfileCard
          patient={patient}
          lastVisit={
            past.find((item) => item.status === "completed")?.startsAt ?? null
          }
          owedCents={
            financeOn
              ? sales.reduce((sum, sale) => sum + sale.outstandingCents, 0)
              : null
          }
          loyalty={loyalty?.enabled ? loyalty : null}
        />
      </div>

      <div className="grid min-w-0 gap-8">
        {loyalty?.enabled && loyalty.prize ? (
          <LoyaltyPrize patientId={patient.id} reward={loyalty.reward} />
        ) : null}
        {patient.notes ? (
          <p className="rounded-2xl bg-status-requested p-4 text-sm break-words whitespace-pre-line text-status-requested-foreground">
            <span className="font-semibold">Observações: </span>
            {patient.notes}
          </p>
        ) : null}
        <HealthAlerts patientId={patient.id} />

        {pendingLinks.map((link) => (
          <PendingLinkNotice
            key={link.provisionalId}
            link={link}
            showExisting={false}
          />
        ))}

        {hasAnamnesis ? <Anamneses patientId={patient.id} /> : null}
        {clinicalOn ? <Evolucoes patientId={patient.id} /> : null}
        {clinicalOn ? (
          <Timeline
            patientId={patient.id}
            filter={timelineFilterOf((await searchParams).linha)}
          />
        ) : null}
        <AppointmentHistory upcoming={upcoming} past={past} />
        {financeOn ? (
          <PatientFinance patientId={patient.id} sales={sales} canQuote />
        ) : null}
      </div>
    </div>
  );
}
