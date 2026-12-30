import type { Metadata, Route } from "next";
import { notFound, redirect } from "next/navigation";

import { requireAdmin } from "@/modules/auth/session";
import { vocabulary } from "@/modules/business-type/vocabulary";
import {
  formatStoredCpf,
  formatStoredPhone,
  type PatientFormInput,
} from "@/modules/patients/fields";
import { getPatient } from "@/modules/patients/patients";

import { PatientForm } from "../../patient-form";
import { AnonymizeForm } from "../anonymize-form";

// No patient data in the title: it would reach the browser history.
export const metadata: Metadata = { title: "Editar cadastro" };

export default async function EditPatientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { clinicId, clinic } = await requireAdmin();
  const { person } = vocabulary(clinic.businessType);
  const { id } = await params;
  const patient = await getPatient(clinicId, id);
  if (!patient) notFound();
  // Also where she lands right after anonymizing: nothing left to edit.
  if (patient.anonymizedAt) redirect(`/admin/pacientes/${patient.id}` as Route);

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
    <div className="grid max-w-3xl gap-6">
      <header className="grid gap-0.5">
        <p className="text-sm break-words text-muted-foreground">
          {patient.name}
        </p>
        <h1 className="font-heading text-2xl font-bold tracking-tight md:text-3xl">
          Editar cadastro
        </h1>
      </header>
      <section
        aria-label="Dados do cadastro"
        className="rounded-2xl border bg-card p-5 md:p-6"
      >
        <PatientForm
          mode="edit"
          id={patient.id}
          defaults={defaults}
          person={person}
        />
      </section>
      <details className="rounded-2xl border border-dashed px-4 py-1 md:px-6">
        <summary className="flex h-11 cursor-pointer items-center rounded-md text-sm font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          Anonimizar {person} (LGPD)
        </summary>
        <div className="my-4 grid gap-4">
          <p className="text-sm text-muted-foreground">
            Use somente quando a própria pessoa pedir a exclusão dos seus dados
            (pedido do titular, LGPD).
          </p>
          <AnonymizeForm id={patient.id} person={person} />
        </div>
      </details>
    </div>
  );
}
