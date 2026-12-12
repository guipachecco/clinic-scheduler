import type { Metadata } from "next";
import Link from "next/link";

import { NewPasswordForm } from "@/app/[slug]/nova-senha/new-password-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MIN_PASSWORD_LENGTH } from "@/modules/auth/password-policy";

export const metadata: Metadata = { title: "Nova senha" };

export default async function AdminNewPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await searchParams;
  const valid = typeof token === "string" && token.length > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild className="text-xl">
          <h1>{valid ? "Nova senha" : "Link inválido"}</h1>
        </CardTitle>
        <CardDescription>
          {valid
            ? `Escolha uma senha com pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`
            : "O link está incompleto ou já foi usado."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {valid ? (
          <NewPasswordForm
            signInHref="/admin/entrar?senha=nova"
            token={token}
          />
        ) : (
          <Link
            href="/admin/esqueci-senha"
            className="text-sm underline underline-offset-4"
          >
            Pedir um novo link
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
