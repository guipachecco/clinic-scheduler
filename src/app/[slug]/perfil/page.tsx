import type { Metadata } from "next";

import { getProfile } from "@/modules/clients/profile";
import { requireClient } from "@/modules/clients/session";
import { formatStoredPhone } from "@/modules/patients/fields";

import { SignOutButton } from "../sign-out-button";
import { PageTitle } from "../ui";

import { NameForm, PasswordForm, PhotoForm } from "./profile-forms";

export const metadata: Metadata = { title: "Perfil" };

const cardClass =
  "grid gap-4 rounded-[1.5rem] border border-foreground/5 bg-card p-5 shadow-[0_10px_34px_-22px_rgba(29,21,48,0.35)]";

// Her account: photo, name and password; her phone in this clinic and the
// e-mail are read-only.
export default async function ProfilePage({
  params,
}: PageProps<"/[slug]/perfil">) {
  const slug = (await params).slug;
  const { ctx, user } = await requireClient(slug, `/${slug}/perfil`, "page");
  const { phone, photoId } = await getProfile(ctx);

  return (
    <>
      <PageTitle>Perfil</PageTitle>
      <section className={cardClass}>
        <PhotoForm slug={slug} name={user.name} photoId={photoId} />
      </section>
      <section className={cardClass}>
        <NameForm slug={slug} name={user.name} />
        {phone ? (
          <div className="grid gap-0.5">
            <span className="text-sm text-muted-foreground">Telefone</span>
            <span className="font-semibold">{formatStoredPhone(phone)}</span>
          </div>
        ) : null}
        <div className="grid gap-0.5">
          <span className="text-sm text-muted-foreground">E-mail</span>
          <span className="font-semibold break-all">{user.email}</span>
        </div>
      </section>
      <section className={cardClass}>
        <h2 className="font-heading text-lg font-semibold">Trocar senha</h2>
        <PasswordForm />
      </section>
      <SignOutButton to={`/${slug}`} />
    </>
  );
}
