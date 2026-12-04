"use server";

import { cookies } from "next/headers";
import * as z from "zod";

import type { Answers } from "@/modules/anamnesis/fields";
import { hashSecret } from "@/modules/anamnesis/links";
import {
  readLink,
  saveLink,
  verifyLink,
} from "@/modules/anamnesis/public-link";
import type { AnamnesisTemplate } from "@/modules/anamnesis/template";
import { findClinic, requestIp } from "@/modules/clients/session";

import { FICHA_COOKIE } from "./cookie";

// The anamnesis the patient answers by link. The answers are health data:
// nothing here logs them, and an unexpected error (whose message may carry
// them) never leaves this file.

// `tag` names the session the screen belongs to, without opening anything:
// another tab of the same phone may hold a newer one in the cookie.
export type Ficha = {
  template: AnamnesisTemplate;
  answers: Answers;
  tag: string;
};

const tagOf = (session: string) => hashSecret(session).slice(0, 16);

export type OpenResult =
  | { ok: true; ficha: Ficha }
  | { ok: false; reason: "wrong" | "gone" | "rate" | "error" };

export type SaveStatus = "saved" | "submitted" | "gone" | "invalid" | "error";

const openSchema = z.tuple([
  z.string().max(60),
  z.string().max(60),
  z.string().max(10),
]);

const SESSION_SECONDS = 2 * 60 * 60;

async function setSession(slug: string, session: string, maxAge: number) {
  (await cookies()).set(FICHA_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: `/${slug}/ficha`,
    maxAge,
  });
}

export async function openFichaAction(
  slug: string,
  code: string,
  birthDate: string,
): Promise<OpenResult> {
  if (!openSchema.safeParse([slug, code, birthDate]).success) {
    return { ok: false, reason: "gone" };
  }
  try {
    if (!(await findClinic(slug))) return { ok: false, reason: "gone" };
    const result = await verifyLink(slug, code, birthDate, await requestIp());
    if (!result.ok) return result;
    const ficha = await readLink(slug, result.session);
    if (!ficha) return { ok: false, reason: "gone" };
    await setSession(slug, result.session, SESSION_SECONDS);
    return { ok: true, ficha: { ...ficha, tag: tagOf(result.session) } };
  } catch {
    return { ok: false, reason: "error" };
  }
}

// What this phone has open, read again on every visit: the page itself would
// come back stale from the router cache.
export async function readFichaAction(
  slug: string,
): Promise<Ficha | "none" | "error"> {
  try {
    const session = (await cookies()).get(FICHA_COOKIE)?.value;
    if (!session || !(await findClinic(slug))) return "none";
    const ficha = await readLink(slug, session);
    return ficha ? { ...ficha, tag: tagOf(session) } : "none";
  } catch {
    return "error";
  }
}

export async function saveFichaAction(
  slug: string,
  tag: string,
  answers: Answers,
  submit: boolean,
): Promise<SaveStatus> {
  try {
    if (!(await findClinic(slug))) return "gone";
    const session = (await cookies()).get(FICHA_COOKIE)?.value ?? "";
    if (tag !== tagOf(session)) return "gone";
    const status = await saveLink(slug, session, answers, submit === true);
    if (status === "submitted" || status === "gone") {
      await setSession(slug, "", 0);
    }
    return status;
  } catch {
    return "error";
  }
}
