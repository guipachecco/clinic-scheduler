import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/app/landing/site-footer";
import { PageTitle } from "@/app/[slug]/ui";
import { getSession } from "@/modules/auth/session";
import { listMyClinics, listPublicClinics } from "@/modules/clients/my-clinics";
import { MY_CLINICS_PATH } from "@/modules/clients/safe-next";

import { AuthShell, authLinkClass } from "../auth-shell";

import { ClinicChoices } from "./clinic-choices";

export const metadata: Metadata = {
  title: "Clínicas",
  description:
    "Encontre sua clínica na Zemana, pelo nome ou perto de você, para criar sua conta e marcar horários online.",
  alternates: { canonical: "/clinicas" },
};

// The clinic list: a new client picks hers and signs up there (the clinic's
// own signup, back to "Suas clínicas"). A signed-in client uses it to become
// a client of another clinic, so her clinics are left out.
export default async function ClinicsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  const session = await getSession();
  const client = session?.user.role === "client" ? session.user : null;
  const [all, mine] = await Promise.all([
    listPublicClinics(),
    client ? listMyClinics(client.id) : Promise.resolve([]),
  ]);
  const taken = new Set(mine.map((clinic) => clinic.slug));
  const clinics = all.filter((clinic) => !taken.has(clinic.slug));

  return (
    <>
      <AuthShell>
        <PageTitle
          description={
            client
              ? "Toque na clínica para completar sua ficha nela. Você usa a mesma conta."
              : "Toque na clínica em que você é atendida para criar sua conta."
          }
        >
          {client ? "Adicionar outra clínica" : "Escolha sua clínica"}
        </PageTitle>
        {clinics.length === 0 ? (
          <p className="rounded-2xl border bg-card p-5 text-muted-foreground">
            {client
              ? "Você já é cliente de todas as clínicas da Zemana."
              : "Nenhuma clínica aceita cadastro online agora."}
          </p>
        ) : (
          <ClinicChoices
            clinics={clinics}
            initialQuery={typeof q === "string" ? q : ""}
          />
        )}
        <p className="text-center text-sm text-muted-foreground">
          {client ? (
            <Link href={MY_CLINICS_PATH} className={authLinkClass}>
              Voltar para suas clínicas
            </Link>
          ) : (
            <>
              Já tem conta?{" "}
              <Link href="/entrar" className={authLinkClass}>
                Entrar
              </Link>
            </>
          )}
        </p>
      </AuthShell>
      <SiteFooter />
    </>
  );
}
