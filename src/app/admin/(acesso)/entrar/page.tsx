import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { QUOTE_URL } from "@/app/landing/quote-link";
import { authLinkClass } from "@/app/(zemana)/auth-shell";
import { SignInSwitch } from "@/app/(zemana)/sign-in-frame";
import { getSession } from "@/modules/auth/session";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getSession()) redirect("/admin");
  const { senha } = await searchParams;

  return (
    <>
      <SignInSwitch here="panel" />
      <Card>
        <CardHeader>
          <CardTitle asChild className="text-xl">
            <h1>Entrar no painel</h1>
          </CardTitle>
          <CardDescription>
            Sua agenda, suas clientes e seu caixa.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {senha === "nova" ? (
            <p role="status" className="text-sm">
              Senha alterada. Entre com a nova senha.
            </p>
          ) : null}
          <LoginForm />
          <Link
            href="/admin/esqueci-senha"
            className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-primary underline underline-offset-4"
          >
            Esqueci minha senha
          </Link>
          <p className="text-center text-sm text-muted-foreground">
            Ainda não usa a Zemana?{" "}
            <a
              href={QUOTE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={authLinkClass}
            >
              Chame no WhatsApp
            </a>
          </p>
        </CardContent>
      </Card>
    </>
  );
}
