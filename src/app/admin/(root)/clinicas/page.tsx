import type { Metadata, Route } from "next";
import Link from "next/link";

import { pricingFor, type PlanId } from "@/app/landing/pricing";
import { Button } from "@/components/ui/button";
import { requireRoot } from "@/modules/auth/session";
import { listClinics } from "@/modules/clinics/clinics";

import {
  openClinicAction,
  toggleBenchmarksAction,
  toggleClinicAction,
} from "./actions";
import { ClinicForm } from "./clinic-form";

export const metadata: Metadata = { title: "Clínicas" };

const STATUS_LABEL = {
  active: "em dia",
  overdue: "atrasada",
  cancelled: "cancelada",
} as const;

function subscriptionLabel(
  plan: string | null,
  status: keyof typeof STATUS_LABEL | null,
): string {
  if (!plan || !status) return "sem assinatura";
  const name = pricingFor(new Date()).plans.find(
    (p) => p.id === (plan as PlanId),
  )?.name;
  return `${name ?? plan} · ${STATUS_LABEL[status]}`;
}

// Root only: every clinic, the one to open in the panel, and a new clinic.
export default async function ClinicsPage() {
  await requireRoot();
  const clinics = await listClinics();

  return (
    <div className="grid gap-8">
      <div className="grid gap-1">
        <h1 className="font-heading text-2xl font-bold tracking-tight md:text-3xl">
          Clínicas
        </h1>
        <p className="text-muted-foreground">
          Escolha a clínica que o painel vai mostrar. Cada clínica só enxerga os
          próprios dados.
        </p>
      </div>

      <ul className="grid gap-3">
        {clinics.map((clinic) => (
          <li
            key={clinic.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5 shadow-sm md:p-6"
          >
            <div className="min-w-0">
              <p className="font-semibold break-words">{clinic.name}</p>
              <p className="text-sm text-muted-foreground">
                /{clinic.slug}
                {clinic.isActive ? "" : " · desativada"}
                {clinic.inBenchmarks ? "" : " · fora da média"}
              </p>
              <p className="text-sm text-muted-foreground">
                {subscriptionLabel(clinic.plan, clinic.subscriptionStatus)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <form action={openClinicAction}>
                <input type="hidden" name="clinicId" value={clinic.id} />
                <Button type="submit">Abrir painel</Button>
              </form>
              <Button asChild variant="outline">
                <Link href={`/admin/clinicas/${clinic.id}` as Route}>
                  Editar
                </Link>
              </Button>
              <form action={toggleBenchmarksAction}>
                <input type="hidden" name="clinicId" value={clinic.id} />
                <input
                  type="hidden"
                  name="on"
                  value={clinic.inBenchmarks ? "false" : "true"}
                />
                <Button type="submit" variant="outline">
                  {clinic.inBenchmarks ? "Tirar da média" : "Pôr na média"}
                </Button>
              </form>
              <form action={toggleClinicAction}>
                <input type="hidden" name="clinicId" value={clinic.id} />
                <input
                  type="hidden"
                  name="active"
                  value={clinic.isActive ? "false" : "true"}
                />
                <Button type="submit" variant="outline">
                  {clinic.isActive ? "Desativar" : "Reativar"}
                </Button>
              </form>
            </div>
          </li>
        ))}
      </ul>

      <section aria-labelledby="nova-clinica" className="grid gap-4">
        <h2 id="nova-clinica" className="font-heading text-lg font-semibold">
          Nova clínica
        </h2>
        <ClinicForm />
      </section>
    </div>
  );
}
