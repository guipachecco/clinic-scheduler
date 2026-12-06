"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { initials } from "@/components/avatar";
import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/modules/auth/error-messages";
import {
  changePasswordSchema,
  profileNameSchema,
  type ChangePasswordValues,
  type ProfileNameValues,
} from "@/modules/clients/forms";

import { TextField } from "../text-field";

import {
  removePhoto,
  saveName,
  uploadPhoto,
  type ProfileResult,
} from "./actions";

const GENERIC_ERROR = "Não foi possível salvar. Tente novamente.";
const MAX_BYTES = 10 * 1024 * 1024;

export function PhotoForm({
  slug,
  name,
  photoId,
}: {
  slug: string;
  name: string;
  photoId: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<ProfileResult>) {
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) setError(result.error);
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    // Checked here too: a body above the server limit never reaches the action.
    if (file.size > MAX_BYTES) {
      setError("A foto deve ter no máximo 10 MB.");
      return;
    }
    const data = new FormData();
    data.set("file", file);
    void run(() => uploadPhoto(slug, data));
  }

  return (
    <div className="grid justify-items-center gap-3 text-center">
      {photoId ? (
        // eslint-disable-next-line @next/next/no-img-element -- private route
        <img
          src={`/${slug}/perfil/foto/${photoId}`}
          alt="Sua foto"
          className="size-24 rounded-full bg-muted object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex size-24 items-center justify-center rounded-full bg-primary font-heading text-3xl font-extrabold text-primary-foreground"
        >
          {initials(name)}
        </span>
      )}
      <input
        ref={input}
        type="file"
        aria-label="Escolher foto"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        onChange={onFile}
      />
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          {pending ? "Salvando..." : photoId ? "Trocar foto" : "Adicionar foto"}
        </Button>
        {photoId ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => run(() => removePhoto(slug))}
          >
            Remover foto
          </Button>
        ) : null}
      </div>
      <FormError message={error} />
      <p className="text-sm text-muted-foreground">
        As clínicas onde você é cliente podem ver sua foto.
      </p>
    </div>
  );
}

export function NameForm({ slug, name }: { slug: string; name: string }) {
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileNameValues>({
    resolver: zodResolver(profileNameSchema),
    defaultValues: { name },
  });

  async function onSubmit(values: ProfileNameValues) {
    setDone(false);
    setFormError(null);
    try {
      const result = await saveName(slug, values);
      if (result.ok) setDone(true);
      else setFormError(result.error);
    } catch {
      setFormError(GENERIC_ERROR);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-3">
      <TextField
        id="name"
        label="Nome"
        autoComplete="name"
        error={errors.name?.message}
        registration={register("name")}
      />
      <FormError message={formError} />
      {done ? (
        <p role="status" className="text-sm">
          Nome salvo.
        </p>
      ) : null}
      <Button type="submit" variant="outline" disabled={isSubmitting}>
        {isSubmitting ? "Salvando..." : "Salvar nome"}
      </Button>
    </form>
  );
}

export function PasswordForm() {
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
  });

  async function onSubmit(values: ChangePasswordValues) {
    setDone(false);
    setFormError(null);
    // Straight to Better Auth, so its attempt limit applies.
    const { error } = await authClient.changePassword({
      currentPassword: values.current,
      newPassword: values.password,
      revokeOtherSessions: true,
    });
    if (error) {
      setFormError(authErrorMessage(error));
      return;
    }
    reset();
    setDone(true);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
      <TextField
        id="current"
        label="Senha atual"
        type="password"
        autoComplete="current-password"
        error={errors.current?.message}
        registration={register("current")}
      />
      <TextField
        id="password"
        label="Nova senha"
        type="password"
        autoComplete="new-password"
        error={errors.password?.message}
        registration={register("password")}
      />
      <TextField
        id="confirm"
        label="Repita a nova senha"
        type="password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        registration={register("confirm")}
      />
      <FormError message={formError} />
      {done ? (
        <p role="status" className="text-sm">
          Senha alterada. As outras sessões foram encerradas.
        </p>
      ) : null}
      <Button type="submit" variant="outline" disabled={isSubmitting}>
        {isSubmitting ? "Salvando..." : "Trocar senha"}
      </Button>
    </form>
  );
}
