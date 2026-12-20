"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { signInHref } from "./sign-in-href";

// The only client part of the 401 page: Next sends unauthorized.tsx with
// every route, so this stays small.
export function UnauthorizedSignIn() {
  return (
    <Link
      href={signInHref(usePathname()) as Route}
      className="underline underline-offset-4"
    >
      Entrar
    </Link>
  );
}
