import type { Metadata } from "next";
import Link from "next/link";

import { NewPasswordForm } from "@/app/[slug]/nova-senha/new-password-form";
import { MIN_PASSWORD_LENGTH } from "@/modules/auth/password-policy";

import { authStandaloneLinkClass } from "../auth-shell";
import { SignInFrame, SignInTitle } from "../sign-in-frame";

export const metadata: Metadata = { title: "Nova senha" };

export default async function ZemanaNewPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await searchParams;

  if (typeof token !== "string" || token.length === 0) {
    return (
      <SignInFrame notes="client" lines={["Senha nova,", "tudo certo."]}>
        <SignInTitle description="O link está incompleto ou já foi usado.">
          Link inválido
        </SignInTitle>
        <Link href="/esqueci-senha" className={authStandaloneLinkClass}>
          Pedir um novo link
        </Link>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame notes="client" lines={["Senha nova,", "tudo certo."]}>
      <SignInTitle
        description={`Escolha uma senha com pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`}
      >
        Nova senha
      </SignInTitle>
      <NewPasswordForm signInHref="/entrar" token={token} />
    </SignInFrame>
  );
}
