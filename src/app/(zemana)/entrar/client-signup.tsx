"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import {
  applyFieldErrors,
  LegalNotice,
} from "@/app/[slug]/cadastro/signup-forms";
import { TextField } from "@/app/[slug]/text-field";
import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import {
  zemanaSignupSchema,
  type ZemanaSignupValues,
} from "@/modules/clients/forms";
import { MY_CLINICS_PATH } from "@/modules/clients/safe-next";

import { signUpOnZemana } from "./actions";

// One Zemana account; the clinics are picked on the next page.
export function ClientSignup() {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ZemanaSignupValues>({
    resolver: zodResolver(zemanaSignupSchema),
  });

  async function onSubmit(values: ZemanaSignupValues) {
    setFormError(null);
    let result;
    try {
      result = await signUpOnZemana(values);
    } catch {
      setFormError("Não foi possível concluir. Tente novamente.");
      return;
    }
    if (!result.ok) {
      setFormError(
        applyFieldErrors(result.fieldErrors, Object.keys(values), setError),
      );
      return;
    }
    const { error } = await authClient.signIn.email({
      email: values.email,
      password: values.password,
    });
    // On an error the account exists all the same: she signs in by hand.
    router.replace(error ? "/entrar" : MY_CLINICS_PATH);
    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="grid grid-cols-1 gap-4"
    >
      <TextField
        id="name"
        label="Nome"
        autoComplete="name"
        error={errors.name?.message}
        registration={register("name")}
      />
      <TextField
        id="email"
        label="E-mail"
        type="email"
        autoComplete="email"
        // The notes on the left watch for a filled field (sign-in-frame.css).
        placeholder=" "
        error={errors.email?.message}
        registration={register("email")}
      />
      <TextField
        id="password"
        label="Senha"
        type="password"
        autoComplete="new-password"
        placeholder=" "
        error={errors.password?.message}
        registration={register("password")}
      />
      <FormError message={formError} />
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting ? "Criando..." : "Criar conta"}
      </Button>
      <LegalNotice />
    </form>
  );
}
