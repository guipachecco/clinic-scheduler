"use client";

import { FormProvider, useForm } from "react-hook-form";

import type { PlanId } from "@/app/landing/pricing";
import { displayClass } from "@/app/landing/ui";
import { cn } from "@/lib/utils";
import type { SignupInput } from "@/modules/billing/fields";

import { LivePhone } from "./live-phone";

// Holds the sign-up form's state above both columns, so the phone on the left
// shows what she types on the right.
export function SignupProvider({
  defaultPlan = "ponto",
  children,
}: {
  defaultPlan?: PlanId;
  children: React.ReactNode;
}) {
  const form = useForm<SignupInput>({
    defaultValues: {
      businessName: "",
      businessType: "other",
      slug: "",
      plan: defaultPlan,
    },
  });
  return <FormProvider {...form}>{children}</FormProvider>;
}

// The purple side of /comecar: a short banner on phones; on wide screens a
// full-height panel with the live phone, which stays put while a step scrolls.
export function SignupArt() {
  return (
    <div className="bg-[var(--noite)] text-white lg:self-stretch">
      <div className="lg:sticky lg:top-[4.5rem] lg:h-[calc(100svh-4.5rem)]">
        <div className="corte-rail flex h-full items-center justify-center gap-[3vw] px-4 py-8 max-lg:before:hidden max-lg:after:hidden lg:px-8">
          <div className="grid w-full max-w-md gap-4 lg:w-auto lg:flex-1 lg:gap-6">
            <p className="w-fit rounded-full bg-highlight px-3.5 py-1.5 text-sm font-extrabold tracking-wide text-[var(--noite)]">
              1º mês por R$ 5
            </p>
            <h1
              className={cn(
                displayClass,
                "text-5xl lg:text-[clamp(2.6rem,4.2vw,5.5rem)]",
              )}
            >
              <span className="lg:block">Sua agenda</span>{" "}
              <span className="lg:block">no ar</span>{" "}
              <span className="text-highlight">hoje.</span>
            </h1>
            <p className="max-w-md text-white/80 lg:text-lg">
              Suas clientes marcam sozinhas pela sua página e recebem o lembrete
              no WhatsApp.
            </p>
          </div>
          <div className="hidden shrink-0 lg:block">
            <LivePhone />
          </div>
        </div>
      </div>
    </div>
  );
}
