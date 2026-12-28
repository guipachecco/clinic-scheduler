import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ClientLoginForm } from "@/app/[slug]/entrar/login-form";
import { GoogleButton, OrDivider } from "@/app/[slug]/google-button";
import { FormError } from "@/components/form-message";
import { GOOGLE_ENABLED } from "@/lib/auth";
import { getSession } from "@/modules/auth/session";
import { MY_CLINICS_PATH } from "@/modules/clients/safe-next";

import { authLinkClass, authStandaloneLinkClass } from "../auth-shell";
import { SignInFrame, SignInSwitch, SignInTitle } from "../sign-in-frame";

import { ClientSignup } from "./client-signup";

export const metadata: Metadata = { title: "Entrar" };

const GOOGLE_FAILED =
  "Não foi possível entrar com o Google. Se esse e-mail é do painel, entre com a senha.";

// Sign-in and, with `?conta=nova`, signup on the same screen.
export default async function ZemanaLoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    conta?: string | string[];
    erro?: string | string[];
  }>;
}) {
  const session = await getSession();
  if (session) {
    redirect(session.user.role === "client" ? "/minhas-clinicas" : "/admin");
  }
  const query = await searchParams;
  const creating = query.conta === "nova";
  const google = GOOGLE_ENABLED ? (
    <>
      <GoogleButton slug={null} next={MY_CLINICS_PATH} />
      {/* Back from Google with an error (also: an e-mail of the panel). */}
      <FormError message={query.erro === "google" ? GOOGLE_FAILED : null} />
      <OrDivider />
    </>
  ) : null;

  return (
    <SignInFrame notes="client" lines={["Seus horários,", "num lugar só."]}>
      <SignInSwitch here="client" />
      {creating ? (
        <>
          <SignInTitle description="Uma conta só, pra todos os lugares que te atendem.">
            Criar conta
          </SignInTitle>
          {google}
          <ClientSignup />
          <p className="text-center text-sm text-muted-foreground">
            Já tem conta?{" "}
            <Link href="/entrar" className={authLinkClass}>
              Entrar
            </Link>
          </p>
        </>
      ) : (
        <>
          <SignInTitle description="Veja e marque seus horários.">
            Entrar
          </SignInTitle>
          {google}
          <ClientLoginForm
            next={MY_CLINICS_PATH}
            panelMessage="Essa conta entra pelo painel."
          />
          <div className="grid gap-1 text-center text-sm">
            <Link href="/esqueci-senha" className={authStandaloneLinkClass}>
              Esqueci minha senha
            </Link>
            <p className="text-muted-foreground">
              Ainda não tem conta?{" "}
              <Link href="/entrar?conta=nova" className={authLinkClass}>
                Criar conta
              </Link>
            </p>
          </div>
        </>
      )}
    </SignInFrame>
  );
}
