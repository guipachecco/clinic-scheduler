"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { TextField } from "@/app/[slug]/text-field";
import { FieldError, FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { PlanId } from "@/app/landing/pricing";
import { slugFromName } from "@/modules/billing/rules";
import type { SignupInput } from "@/modules/billing/fields";
import {
  BUSINESS_TYPE_LABELS,
  BUSINESS_TYPES,
} from "@/modules/business-type/vocabulary";
import { MIN_PASSWORD_LENGTH } from "@/modules/auth/password-policy";
import { formatBrPhoneInput } from "@/modules/patients/fields";

import { startSignupAction } from "./actions";

type ShownPlan = { id: PlanId; name: string; audience: string; price: string };

// One long form in four short blocks. The server validates everything and
// answers per field (including "that address is taken").
export function SignupForm({
  plans,
  defaultPlan = "ponto",
}: {
  plans: ShownPlan[];
  defaultPlan?: PlanId;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    getFieldState,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({
    defaultValues: { businessType: "other", plan: defaultPlan },
  });

  const name = register("businessName", {
    // Suggests the address while she has not typed her own.
    onChange: (event) => {
      if (!getFieldState("slug").isDirty) {
        setValue("slug", slugFromName(event.target.value));
      }
    },
  });

  async function onSubmit(values: SignupInput) {
    setFormError(null);
    let result;
    try {
      result = await startSignupAction(values);
    } catch {
      // isSubmitting goes back to false once this returns.
      setFormError("Não deu certo agora. Tente de novo em instantes.");
      return;
    }
    if (result.ok) {
      router.push(`/comecar/pix/${result.draftId}` as Route);
      return;
    }
    for (const [field, message] of Object.entries(result.fieldErrors ?? {})) {
      setError(field as keyof SignupInput, { message });
    }
    setFormError(result.formError ?? null);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-8">
      <fieldset className="grid gap-4">
        <legend className="mb-1 font-heading text-lg font-semibold">
          1. Seu negócio
        </legend>
        <TextField
          id="negocio-nome"
          label="Nome do negócio"
          autoComplete="organization"
          error={errors.businessName?.message}
          registration={name}
        />
        <div className="grid gap-2">
          <Label htmlFor="negocio-tipo">Tipo de negócio</Label>
          <NativeSelect id="negocio-tipo" {...register("businessType")}>
            {BUSINESS_TYPES.map((type) => (
              <option key={type} value={type}>
                {BUSINESS_TYPE_LABELS[type]}
              </option>
            ))}
          </NativeSelect>
          <FieldError
            id="negocio-tipo-error"
            message={errors.businessType?.message}
          />
        </div>
        <TextField
          id="negocio-whatsapp"
          label="WhatsApp"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          mask={formatBrPhoneInput}
          error={errors.whatsappPhone?.message}
          registration={register("whatsappPhone")}
        />
        <TextField
          id="negocio-endereco"
          label="Endereço da página"
          autoComplete="off"
          autoCapitalize="none"
          error={errors.slug?.message}
          registration={register("slug")}
        />
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-1 font-heading text-lg font-semibold">
          2. Quem é você
        </legend>
        <TextField
          id="dona-nome"
          label="Seu nome"
          autoComplete="name"
          error={errors.ownerName?.message}
          registration={register("ownerName")}
        />
        <TextField
          id="dona-documento"
          label="CPF ou CNPJ"
          inputMode="numeric"
          autoComplete="off"
          error={errors.cpfCnpj?.message}
          registration={register("cpfCnpj")}
        />
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-1 font-heading text-lg font-semibold">
          3. Seu acesso
        </legend>
        <TextField
          id="dona-email"
          label="E-mail"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          registration={register("email")}
        />
        <TextField
          id="dona-senha"
          label="Senha"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          registration={register("password")}
        />
        <p className="-mt-2 text-sm text-muted-foreground">
          Pelo menos {MIN_PASSWORD_LENGTH} caracteres.
        </p>
      </fieldset>

      <fieldset className="grid gap-3" aria-describedby="plano-dica">
        <legend className="mb-1 font-heading text-lg font-semibold">
          4. Seu plano
        </legend>
        <p id="plano-dica" className="text-sm text-muted-foreground">
          O primeiro mês é R$ 5,00. Do segundo mês em diante vale o preço do
          plano.
        </p>
        {plans.map((plan) => (
          <label
            key={plan.id}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
          >
            <input
              type="radio"
              value={plan.id}
              aria-label={plan.name}
              aria-describedby={`plano-${plan.id}`}
              className="size-4 accent-primary"
              {...register("plan")}
            />
            <span className="grid" id={`plano-${plan.id}`}>
              <span className="font-semibold">
                {plan.name} · {plan.price}/mês
              </span>
              <span className="text-sm text-muted-foreground">
                {plan.audience}
              </span>
            </span>
          </label>
        ))}
        <FieldError id="plano-error" message={errors.plan?.message} />
      </fieldset>

      <FormError message={formError} />
      <Button type="submit" disabled={isSubmitting} size="lg">
        {isSubmitting ? "Gerando o Pix…" : "Gerar Pix de R$ 5,00"}
      </Button>
    </form>
  );
}
