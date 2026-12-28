import type { Metadata } from "next";

import { ConfirmEmail } from "@/app/[slug]/confirmar-email/confirm-email";
import { getClientUser } from "@/modules/clients/session";

import { SignInFrame } from "../sign-in-frame";

export const metadata: Metadata = { title: "Confirmar e-mail" };

// Opened from the confirmation e-mail of a signup on Zemana itself.
export default async function ZemanaConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const user = await getClientUser();

  return (
    <SignInFrame notes="client" lines={["Seus horários,", "num lugar só."]}>
      <ConfirmEmail
        slug={null}
        token={typeof token === "string" ? token : ""}
        email={user && !user.emailVerified ? user.email : null}
      />
    </SignInFrame>
  );
}
