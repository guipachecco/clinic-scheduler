import type { Metadata } from "next";
import Link from "next/link";

import { ForgotPasswordForm } from "@/app/[slug]/esqueci-senha/forgot-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Esqueci a senha" };

export default function AdminForgotPasswordPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle asChild className="text-xl">
          <h1>Esqueci a senha</h1>
        </CardTitle>
        <CardDescription>
          Enviamos um link para você criar uma nova senha.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ForgotPasswordForm redirectTo="/admin/nova-senha" />
        <Link
          href="/admin/entrar"
          className="text-sm underline underline-offset-4"
        >
          Voltar para entrar
        </Link>
      </CardContent>
    </Card>
  );
}
