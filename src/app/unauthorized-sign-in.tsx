"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import { signInHref } from "./sign-in-href";

// The only client part of the 401 page: Next sends unauthorized.tsx with
// every route, so this stays small.
export function UnauthorizedSignIn() {
  return (
    <Button asChild size="lg">
      <Link href={signInHref(usePathname()) as Route}>Entrar</Link>
    </Button>
  );
}
