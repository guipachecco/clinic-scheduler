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
    <Card>
      <CardHeader>
        <CardTitle asChild className="text-xl">
          <h1>Entrar no painel</h1>
        </CardTitle>
        <CardDescription>Acesso restrito à equipe da clínica.</CardDescription>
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
          className="text-sm underline underline-offset-4"
        >
          Esqueci a senha
        </Link>
      </CardContent>
    </Card>
  );
}
