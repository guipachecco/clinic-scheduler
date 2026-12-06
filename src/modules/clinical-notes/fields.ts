import * as z from "zod";

// What the panel fills in for a session note. Pure: safe for client
// components. The limits match the CHECKs of migration 0050.

export const NOTE_TEXT_MAX = 4000;
export const NOTE_PRODUCTS_MAX = 30;

export type NoteStatus = "draft" | "completed";

export const NOTE_STATUS_LABELS: Record<NoteStatus, string> = {
  draft: "Rascunho",
  completed: "Concluída",
};

const text = (max: number) => z.string().trim().max(max);

export const noteProductSchema = z.object({
  name: text(120).min(1, "Informe o produto."),
  quantity: z.number().int().min(1).max(999).nullable(),
  lot: text(60),
  expiry: text(20),
});

export type NoteProduct = z.infer<typeof noteProductSchema>;

export const noteInputSchema = z.object({
  professionalId: z.uuid(),
  performedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  procedure: text(NOTE_TEXT_MAX),
  complication: text(NOTE_TEXT_MAX),
  guidance: text(NOTE_TEXT_MAX),
  nextSteps: text(NOTE_TEXT_MAX),
  products: z.array(noteProductSchema).max(NOTE_PRODUCTS_MAX),
});

export type NoteInput = z.infer<typeof noteInputSchema>;

export const addendumSchema = text(NOTE_TEXT_MAX).min(1);
