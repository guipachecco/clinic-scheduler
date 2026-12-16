"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";

import { TextField } from "@/app/[slug]/text-field";
import { FieldError, FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import type { PlanId } from "@/app/landing/pricing";
import { cn } from "@/lib/utils";
import { slugFromName } from "@/modules/billing/rules";
import { signupSchema, type SignupInput } from "@/modules/billing/fields";
import {
  BUSINESS_TYPE_LABELS,
  BUSINESS_TYPES,
} from "@/modules/business-type/vocabulary";
import { MIN_PASSWORD_LENGTH } from "@/modules/auth/password-policy";
import { formatBrPhoneInput } from "@/modules/patients/fields";

import { startSignupAction } from "./actions";

type ShownPlan = { id: PlanId; name: string; audience: string; price: string };

// One short step at a time. Every step stays mounted, so going back keeps what
// she typed.
const STEPS: { title: string; fields: (keyof SignupInput)[] }[] = [
  {
    title: "Seu negócio",
    fields: ["businessName", "businessType", "whatsappPhone", "slug"],
  },
  { title: "Você", fields: ["ownerName", "cpfCnpj"] },
  { title: "Acesso e Pix", fields: ["email", "password", "plan"] },
];
const LAST = STEPS.length - 1;

const legendClass =
  "mb-4 font-heading text-2xl font-extrabold tracking-tight outline-none";

// Checks each step in the browser; the server validates everything again and
// answers per field (including "that address is taken").
export function SignupForm({ plans }: { plans: ShownPlan[] }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    setValue,
    getFieldState,
    formState: { errors, isSubmitting },
  } = useFormContext<SignupInput>();
  const plan = useWatch<SignupInput, "plan">({ name: "plan" });
  const chosenPlan = plans.find((p) => p.id === plan);

  // After a step change, focus goes to its first wrong field, or else to the
  // new step's title (never on the first render).
  const titles = useRef<(HTMLLegendElement | null)[]>([]);
  const shownStep = useRef(0);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    const wrong = STEPS[step].fields.find((f) => getFieldState(f).error);
    if (wrong) setFocus(wrong);
    else titles.current[step]?.focus();
  }, [step, getFieldState, setFocus]);

  // Shows the messages and opens the first step that has one.
  function showErrors(fieldErrors: Partial<Record<string, string>>) {
    for (const [field, message] of Object.entries(fieldErrors)) {
      setError(field as keyof SignupInput, { message });
    }
    const first = STEPS.findIndex((s) => s.fields.some((f) => fieldErrors[f]));
    if (first === -1) return;
    if (first === step) {
      setFocus(STEPS[first].fields.find((f) => fieldErrors[f])!);
    }
    setStep(first);
  }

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
    // Later steps are still empty: only the ones she has seen count.
    const seen = STEPS.slice(0, step + 1).flatMap((s) => s.fields);
    const wrong: Partial<Record<string, string>> = {};
    for (const issue of signupSchema.safeParse(values).error?.issues ?? []) {
      const field = issue.path[0] as keyof SignupInput;
      if (seen.includes(field)) wrong[field] ??= issue.message;
    }
    if (Object.keys(wrong).length > 0) {
      showErrors(wrong);
      return;
    }
    if (step < LAST) {
      setStep(step + 1);
      return;
    }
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
    showErrors(result.fieldErrors ?? {});
    setFormError(result.formError ?? null);
  }

  const legend = (index: number, text: string) => (
    <legend
      ref={(node) => {
        titles.current[index] = node;
      }}
      tabIndex={-1}
      className={legendClass}
    >
      {text}
    </legend>
  );

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-6">
      <ol aria-label="Etapas do cadastro" className="flex gap-2">
        {STEPS.map(({ title }, index) => (
          <li
            key={title}
            aria-current={index === step ? "step" : undefined}
            className={cn(
              "flex-1 border-t-4 pt-2 text-xs font-semibold text-muted-foreground",
              index <= step && "border-primary text-foreground",
            )}
          >
            {index + 1}. {title}
          </li>
        ))}
      </ol>

      <fieldset hidden={step !== 0} className="grid gap-4">
        {legend(0, "Conte do seu negócio")}
        <TextField
          id="negocio-nome"
          label="Nome do negócio"
          placeholder="Studio Ana"
          autoComplete="organization"
          error={errors.businessName?.message}
          registration={name}
        />
        <div
          role="radiogroup"
          aria-labelledby="negocio-tipo"
          className="grid gap-2"
        >
          <span id="negocio-tipo" className="text-sm leading-none font-medium">
            Tipo de negócio
          </span>
          <div className="flex flex-wrap gap-2">
            {BUSINESS_TYPES.map((type) => (
              <label
                key={type}
                className="relative inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3 text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
              >
                <input
                  type="radio"
                  value={type}
                  className="sr-only"
                  {...register("businessType")}
                />
                {BUSINESS_TYPE_LABELS[type]}
              </label>
            ))}
          </div>
          <FieldError
            id="negocio-tipo-error"
            message={errors.businessType?.message}
          />
        </div>
        <TextField
          id="negocio-whatsapp"
          label="WhatsApp"
          type="tel"
          placeholder="(48) 99999-0000"
          autoComplete="tel"
          inputMode="tel"
          mask={formatBrPhoneInput}
          error={errors.whatsappPhone?.message}
          registration={register("whatsappPhone")}
        />
        <TextField
          id="negocio-endereco"
          label="Endereço da página"
          placeholder="studio-ana"
          autoComplete="off"
          autoCapitalize="none"
          error={errors.slug?.message}
          registration={register("slug")}
        />
      </fieldset>

      <fieldset hidden={step !== 1} className="grid gap-4">
        {legend(1, "Quem é você?")}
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

      <fieldset hidden={step !== 2} className="grid gap-4">
        {legend(2, "Crie seu acesso")}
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

      <fieldset hidden={step !== 2} className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">
          Seu plano a partir do 2º mês
        </legend>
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

      <div className="grid gap-1 rounded-xl bg-accent p-4">
        <p className="flex items-baseline justify-between gap-3">
          Hoje, no Pix
          <b className="font-heading text-2xl font-extrabold">R$ 5,00</b>
        </p>
        {chosenPlan ? (
          <p className="text-sm text-muted-foreground">
            Do 2º mês em diante: plano {chosenPlan.name}, {chosenPlan.price}
            /mês.{step < LAST ? " Você escolhe o plano na etapa 3." : null}
          </p>
        ) : null}
      </div>

      <FormError message={formError} />
      <div className="flex gap-3">
        {step > 0 ? (
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => setStep(step - 1)}
            className="min-h-14 rounded-full px-6"
          >
            Voltar
          </Button>
        ) : null}
        <Button
          type="submit"
          disabled={isSubmitting}
          className="min-h-14 flex-1 rounded-full bg-highlight font-heading text-lg font-bold text-highlight-foreground hover:bg-highlight/90"
        >
          {step < LAST
            ? "Continuar"
            : isSubmitting
              ? "Gerando o Pix…"
              : "Gerar Pix de R$ 5,00"}
        </Button>
      </div>
    </form>
  );
}
