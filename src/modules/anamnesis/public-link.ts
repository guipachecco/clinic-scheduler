import "server-only";

import { sql } from "drizzle-orm";

import { clientDb } from "@/db/client";
import { consumeRateLimit } from "@/modules/platform/rate-limit";

import { ANSWERS_MAX_BYTES, answersSchema, type Answers } from "./fields";
import { hashSecret, newSecret } from "./links";
import { getTemplate, type AnamnesisTemplate } from "./template";

// The patient's side of the link: no account, only the code she received and
// her birth date. It runs as app_client through the definer functions of
// migration 0048, which check everything again. Nothing here is logged.

const VERIFY_LIMIT = { window: 60 * 10, max: 30 };
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export type VerifyResult =
  | { ok: true; session: string }
  | { ok: false; reason: "wrong" | "gone" | "rate" };

export async function verifyLink(
  slug: string,
  code: string,
  birthDate: string,
  ip: string | null,
): Promise<VerifyResult> {
  const key = `ficha:${(ip ?? "").trim().slice(0, 64) || "unknown"}`;
  if (!(await consumeRateLimit(key, VERIFY_LIMIT))) {
    return { ok: false, reason: "rate" };
  }
  if (!SECRET_PATTERN.test(code)) return { ok: false, reason: "gone" };
  // A date that does not exist is a typo, not a guess: it costs no attempt.
  if (!isRealDate(birthDate)) return { ok: false, reason: "wrong" };
  const session = newSecret();
  const result = await clientDb.execute<{ status: string }>(
    sql`select clinical_link_verify(${slug}, ${hashSecret(code)}, ${birthDate}::date, ${hashSecret(session)}) as status`,
  );
  const status = result.rows[0]?.status;
  if (status === "ok") return { ok: true, session };
  return { ok: false, reason: status === "wrong" ? "wrong" : "gone" };
}

export async function readLink(
  slug: string,
  session: string,
): Promise<{ template: AnamnesisTemplate; answers: Answers } | null> {
  if (!SECRET_PATTERN.test(session)) return null;
  const result = await clientDb.execute<{ template: string; answers: Answers }>(
    sql`select template, answers from clinical_link_read(${slug}, ${hashSecret(session)})`,
  );
  const row = result.rows[0];
  const template = row && getTemplate(row.template);
  return template ? { template, answers: row.answers } : null;
}

export async function saveLink(
  slug: string,
  session: string,
  answers: unknown,
  submit: boolean,
): Promise<"saved" | "submitted" | "gone" | "invalid"> {
  if (!SECRET_PATTERN.test(session)) return "gone";
  const opened = await readLink(slug, session);
  let values: Answers = {};
  // Not open: the database says whether it was already submitted.
  if (opened) {
    const parsed = answersSchema(opened.template).safeParse(answers);
    if (!parsed.success) return "invalid";
    values = parsed.data;
    const blank = Object.values(values)
      .flat()
      .every((value) => !value.trim());
    if (submit && blank) return "invalid";
    if (Buffer.byteLength(JSON.stringify(values), "utf8") > ANSWERS_MAX_BYTES) {
      return "invalid";
    }
  }
  const result = await clientDb.execute<{
    status: "saved" | "submitted" | "gone";
  }>(
    sql`select clinical_link_save(${slug}, ${hashSecret(session)}, ${JSON.stringify(values)}::jsonb, ${submit}) as status`,
  );
  return result.rows[0]?.status ?? "gone";
}
