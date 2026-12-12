import * as z from "zod";

import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/modules/auth/password-policy";
import { isValidCpfCnpj } from "@/modules/asaas/rules";
import { BUSINESS_TYPES } from "@/modules/business-type/vocabulary";
import { clinicFormSchema } from "@/modules/clinics/fields";
import { normalizeBrPhone } from "@/modules/patients/fields";

// Client-safe validation for the self-signup form (/comecar).

export const signupSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(1, "Informe o nome do negócio.")
    .max(100, "O nome pode ter no máximo 100 caracteres."),
  businessType: z.enum(BUSINESS_TYPES, { error: "Escolha o tipo do negócio." }),
  whatsappPhone: z.string().transform((value, ctx) => {
    const phone = normalizeBrPhone(value.trim());
    if (!phone) {
      ctx.addIssue({
        code: "custom",
        message: "Informe um WhatsApp brasileiro com DDD.",
      });
      return z.NEVER;
    }
    return phone;
  }),
  slug: clinicFormSchema.shape.slug,
  ownerName: z
    .string()
    .trim()
    .min(1, "Informe o seu nome.")
    .max(100, "O nome pode ter no máximo 100 caracteres."),
  cpfCnpj: z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .refine(isValidCpfCnpj, "CPF ou CNPJ inválido."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "E-mail inválido." })),
  password: z
    .string()
    .min(
      MIN_PASSWORD_LENGTH,
      `A senha precisa de pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
    )
    .max(
      MAX_PASSWORD_LENGTH,
      `A senha pode ter no máximo ${MAX_PASSWORD_LENGTH} caracteres.`,
    ),
  plan: z.enum(["virgula", "ponto", "ponto-final"], {
    error: "Escolha um plano.",
  }),
});

export type SignupInput = z.input<typeof signupSchema>;
export type SignupValues = z.output<typeof signupSchema>;
