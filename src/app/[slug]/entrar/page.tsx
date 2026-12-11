import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  getClientUser,
  requireClinic,
  safeNext,
} from "@/modules/clients/session";

import { FormError } from "@/components/form-message";
import { GOOGLE_ENABLED } from "@/lib/auth";

import { GoogleButton, OrDivider } from "../google-button";
import { PageTitle } from "../ui";

import { ClientLoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

const GOOGLE_FAILED =
  "Não foi possível entrar com o Google. Se esse e-mail é do painel da clínica, entre com a senha.";

export default async function ClientLoginPage({
  params,
  searchParams,
}: PageProps<"/[slug]/entrar">) {
  const clinic = await requireClinic((await params).slug);
  const query = await searchParams;
  const next = safeNext(clinic.slug, query.next) ?? `/${clinic.slug}/marcar`;
  if (await getClientUser()) redirect(next);
  const linkClass =
    "font-semibold text-primary-text underline underline-offset-4";

  return (
    <>
      <PageTitle description="Entre com o e-mail e a senha da sua conta.">
        Entrar
      </PageTitle>
      {GOOGLE_ENABLED && (
        <>
          <GoogleButton slug={clinic.slug} next={next} />
          {/* Back from Google with an error (also: an e-mail of the panel). */}
          <FormError message={query.erro === "google" ? GOOGLE_FAILED : null} />
          <OrDivider />
        </>
      )}
      <ClientLoginForm next={next} />
      <div className="grid gap-2 text-center text-sm">
        <Link href={`/${clinic.slug}/esqueci-senha`} className={linkClass}>
          Esqueci minha senha
        </Link>
        <p className="text-muted-foreground">
          Ainda não tem conta?{" "}
          <Link
            href={
              `/${clinic.slug}/cadastro?next=${encodeURIComponent(next)}` as Route
            }
            className={linkClass}
          >
            Criar conta
          </Link>
        </p>
      </div>
    </>
  );
}
