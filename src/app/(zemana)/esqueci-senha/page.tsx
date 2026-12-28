import type { Metadata } from "next";

import { ForgotPasswordForm } from "@/app/[slug]/esqueci-senha/forgot-form";

import { SignInFrame, SignInTitle } from "../sign-in-frame";

export const metadata: Metadata = { title: "Esqueci minha senha" };

export default function ZemanaForgotPasswordPage() {
  return (
    <SignInFrame notes="client" lines={["Esqueceu?", "A gente resolve."]}>
      <SignInTitle description="Enviamos um link para você criar uma nova senha.">
        Esqueci minha senha
      </SignInTitle>
      <ForgotPasswordForm redirectTo="/nova-senha" />
    </SignInFrame>
  );
}
