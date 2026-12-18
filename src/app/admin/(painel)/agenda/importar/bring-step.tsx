"use client";

import { useId, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkLink } from "@/modules/agenda-import/link";
import { cn } from "@/lib/utils";

import { Icon } from "./icons";
import { PhoneGuide, type Device } from "./phone-guide";
import { CARD, StepHeader } from "./steps";

export type ReadFailure =
  { reason: string; source: "link" | "file" } | { formError: string };

const OK_TEXT = {
  icloud: "Link do iCloud reconhecido. Pode ler.",
  google: "Link do Google Agenda reconhecido. Pode ler.",
  other: "Link reconhecido. Pode ler.",
};

// What went wrong and what to do, glued to the field (link) or the file box.
function failureText(
  reason: string,
  source: "link" | "file",
): { title: string; help?: string } {
  switch (reason) {
    case "private":
      return {
        title: "Esse link pede senha.",
        help: "No iPhone, confira se o Calendário Público está ligado.",
      };
    case "empty":
      return {
        title: "Não achamos nenhum horário de hoje em diante nessa agenda.",
        help: "Era a agenda certa?",
      };
    case "too_big":
      return {
        title: "Essa agenda passa de 2 MB.",
        help: "Envie um arquivo só com os próximos meses.",
      };
    case "timeout":
      return {
        title: "A agenda demorou demais para responder.",
        help: "Tente de novo em instantes.",
      };
    case "unreachable":
      return {
        title: "Não conseguimos abrir esse link.",
        help: "Confira se você copiou o link inteiro.",
      };
    case "not_ics":
      return source === "file"
        ? {
            title: "Esse arquivo não é uma agenda.",
            help: "Escolha o arquivo que termina em .ics.",
          }
        : {
            title: "Esse link não leva a uma agenda.",
            help: "Copie de novo o link da agenda, como no passo a passo abaixo.",
          };
    default:
      return {
        title: "Isso não parece um link.",
        help: "O link da agenda começa com https:// ou webcal://.",
      };
  }
}

function ErrorBox({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div
      id={id}
      role="alert"
      className="grid gap-2 rounded-xl bg-[#b3261e]/6 p-3"
    >
      {children}
    </div>
  );
}

function ErrorTitle({ children }: { children: ReactNode }) {
  return (
    <p className="text-[13px] leading-[1.45] text-[#b3261e]">
      <Icon
        name="alert"
        size={16}
        stroke={2.2}
        className="mr-[5px] inline align-[-3px]"
      />
      <b>{children}</b>
    </p>
  );
}

function Choice({
  on,
  onSelect,
  icon,
  iconClass,
  title,
  text,
  badge,
}: {
  on: boolean;
  onSelect: () => void;
  icon: ReactNode;
  iconClass: string;
  title: string;
  text: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onSelect}
      className={cn(
        "relative grid cursor-pointer content-start justify-items-start gap-1.5 rounded-[18px] border-[1.5px] border-border bg-card p-4 text-left transition-[border-color,box-shadow] outline-none hover:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-ring/50",
        on &&
          "border-primary shadow-[0_0_0_4px_rgb(42_0_129/0.08)] hover:border-primary",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-4 right-4 size-5 rounded-full border-2 border-border",
          on && "border-[6px] border-primary",
        )}
      />
      <span
        className={cn(
          "inline-flex size-10 items-center justify-center rounded-xl",
          iconClass,
        )}
      >
        {icon}
      </span>
      <b className="text-[15px]">{title}</b>
      <small className="text-[13px] leading-[1.4] text-muted-foreground">
        {text}
      </small>
      {badge ? (
        <span className="inline-flex w-fit items-center rounded-full bg-[#25d366]/15 px-2 py-0.5 text-[11px] font-bold text-[#13883f]">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

// Tela 2, "Trazer": paste the calendar link (checked here as she types) or
// send an .ics file. Nothing is saved until the review is imported.
export function BringStep({
  busy,
  failure,
  onEdit,
  onReadLink,
  onReadFile,
}: {
  busy: boolean;
  failure: ReadFailure | null;
  onEdit: () => void;
  onReadLink: (link: string) => void;
  onReadFile: (file: File) => void;
}) {
  const [mode, setMode] = useState<"link" | "file">("link");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [device, setDevice] = useState<Device>("iphone");
  const guideRef = useRef<HTMLElement>(null);
  const errorId = useId();

  const checked = link.trim() ? checkLink(link) : null;
  const serverFailure =
    failure && "reason" in failure && failure.source === mode
      ? failureText(failure.reason, mode)
      : null;
  const linkError =
    mode === "link" && (serverFailure || (checked && !checked.ok));
  const googlePage = checked && !checked.ok && checked.reason === "google_page";
  const canRead =
    !busy &&
    !serverFailure &&
    (mode === "link" ? Boolean(checked?.ok) : file !== null);

  function edit(next: () => void) {
    next();
    if (failure) onEdit();
  }

  function pick(files: FileList | null) {
    const chosen = files?.[0];
    if (chosen) edit(() => setFile(chosen));
  }

  function showAndroid() {
    setDevice("android");
    guideRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <StepHeader step={1} title="Importar agenda do celular">
        Traga os horários que você já marcou. Nada entra na sua agenda antes de
        você conferir.
      </StepHeader>

      <form
        className={cn(CARD, "grid gap-5 p-5 md:p-6")}
        onSubmit={(event) => {
          event.preventDefault();
          if (!canRead) return;
          if (mode === "link") onReadLink(link);
          else if (file) onReadFile(file);
        }}
      >
        <div className="grid gap-2">
          <span
            id={`${errorId}-como`}
            className="text-xs font-bold tracking-[0.08em] text-primary uppercase"
          >
            Como você quer trazer?
          </span>
          <div
            role="radiogroup"
            aria-labelledby={`${errorId}-como`}
            className="grid gap-3 sm:grid-cols-2"
          >
            <Choice
              on={mode === "link"}
              onSelect={() => edit(() => setMode("link"))}
              icon={<Icon name="link" />}
              iconClass="bg-primary/8 text-primary"
              title="Colar o link da agenda"
              text="Dá para fazer só pelo celular. É o jeito mais rápido."
              badge="Recomendado"
            />
            <Choice
              on={mode === "file"}
              onSelect={() => edit(() => setMode("file"))}
              icon={<Icon name="file" />}
              iconClass="bg-muted text-foreground"
              title="Enviar um arquivo .ics"
              text="Se você já baixou a agenda no computador."
            />
          </div>
        </div>

        {mode === "link" ? (
          <div className="grid gap-2">
            <Label htmlFor={`${errorId}-link`}>Link da sua agenda</Label>
            <div className="relative">
              <Input
                id={`${errorId}-link`}
                value={link}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="Cole aqui o link copiado"
                aria-invalid={linkError ? true : undefined}
                aria-describedby={`${errorId}-help`}
                onChange={(event) => edit(() => setLink(event.target.value))}
                className={cn(
                  checked?.ok &&
                    !serverFailure &&
                    "border-[#13883f] pr-11 shadow-[0_0_0_3px_rgb(19_136_63/0.12)] hover:border-[#13883f] focus-visible:border-[#13883f] focus-visible:ring-[#13883f]/20",
                  linkError &&
                    "border-[#b3261e] shadow-[0_0_0_3px_rgb(179_38_30/0.12)] hover:border-[#b3261e] focus-visible:border-[#b3261e] focus-visible:ring-[#b3261e]/20",
                )}
              />
              {checked?.ok && !serverFailure ? (
                <span className="absolute top-1/2 right-3 -translate-y-1/2 text-[#13883f]">
                  <Icon name="check" stroke={2.4} />
                </span>
              ) : null}
            </div>
            <div id={`${errorId}-help`}>
              {serverFailure ? (
                <ErrorBox id={`${errorId}-erro`}>
                  <ErrorTitle>{serverFailure.title}</ErrorTitle>
                  {serverFailure.help ? (
                    <p className="text-sm">{serverFailure.help}</p>
                  ) : null}
                </ErrorBox>
              ) : googlePage ? (
                <ErrorBox id={`${errorId}-erro`}>
                  <ErrorTitle>
                    Esse é o link da tela do Google Agenda, não o da agenda.
                  </ErrorTitle>
                  <p className="text-sm">
                    No Google, o link certo fica em{" "}
                    <b>
                      Configurações → sua agenda → Endereço secreto no formato
                      iCal
                    </b>
                    . Ele termina em{" "}
                    <code className="rounded bg-muted px-1">.ics</code>.
                  </p>
                  <button
                    type="button"
                    onClick={showAndroid}
                    className="w-fit cursor-pointer text-sm font-semibold text-primary underline underline-offset-4"
                  >
                    Ver o passo a passo do Android
                  </button>
                </ErrorBox>
              ) : checked && !checked.ok ? (
                <ErrorBox id={`${errorId}-erro`}>
                  <ErrorTitle>
                    {failureText("invalid", "link").title}
                  </ErrorTitle>
                  <p className="text-sm">
                    {failureText("invalid", "link").help}
                  </p>
                </ErrorBox>
              ) : checked?.ok ? (
                <p className="text-[13px] leading-[1.45] text-[#13883f]">
                  <Icon
                    name="check"
                    size={16}
                    stroke={2.4}
                    className="mr-[5px] inline align-[-3px]"
                  />
                  {OK_TEXT[checked.source]}
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="grid gap-2">
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                pick(event.dataTransfer.files);
              }}
              className={cn(
                "grid place-items-center gap-2 rounded-2xl border-2 border-dashed border-primary/25 bg-primary/[0.03] px-4 py-7 text-center",
                dragging && "border-primary bg-primary/6",
                serverFailure && "border-[#b3261e]/50",
              )}
            >
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/8 text-primary">
                <Icon name="file" />
              </span>
              {file ? (
                <p className="text-sm">
                  <b className="break-all">{file.name}</b>
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Solte aqui o arquivo da agenda, que termina em .ics
                </p>
              )}
              <label className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-input bg-card px-4 text-sm font-semibold shadow-xs hover:border-primary/50 hover:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50">
                {file ? "Trocar arquivo" : "Escolher arquivo"}
                <input
                  type="file"
                  accept=".ics,text/calendar"
                  aria-label="Arquivo da agenda"
                  className="sr-only"
                  onChange={(event) => pick(event.target.files)}
                />
              </label>
            </div>
            {serverFailure ? (
              <ErrorBox id={`${errorId}-erro`}>
                <ErrorTitle>{serverFailure.title}</ErrorTitle>
                {serverFailure.help ? (
                  <p className="text-sm">{serverFailure.help}</p>
                ) : null}
              </ErrorBox>
            ) : null}
          </div>
        )}

        {failure && "formError" in failure ? (
          <p role="alert" className="text-sm text-destructive">
            {failure.formError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!canRead}>
            Ler minha agenda
          </Button>
          {linkError ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => edit(() => setMode("file"))}
            >
              Prefiro enviar o arquivo
            </Button>
          ) : (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Icon name="lock" size={16} />A Zemana só lê. Nada muda no seu
              celular.
            </span>
          )}
        </div>
      </form>

      {mode === "link" ? (
        <PhoneGuide ref={guideRef} device={device} onDevice={setDevice} />
      ) : null}
    </div>
  );
}
