"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { QuestionField } from "@/components/anamnesis-question";
import { FieldError, FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Answers } from "@/modules/anamnesis/fields";

import {
  openFichaAction,
  readFichaAction,
  saveFichaAction,
  type Ficha,
  type OpenResult,
  type SaveStatus,
} from "./actions";

// The patient answers one section at a time. The code and the answers live in
// memory and on the server only: nothing goes to the browser's storage.

const GONE = "Este link não está mais disponível. Peça outro à clínica.";
const REOPEN = "Abra de novo o link que a clínica enviou.";
const NOT_SAVED = "Não salvou. Confira a internet e tente de novo.";

const OPEN_ERRORS = {
  wrong: "A data não confere.",
  rate: "Muitas tentativas. Tente de novo em alguns minutos.",
  error: "Não foi possível abrir. Confira a internet e tente de novo.",
} as const;

type Step =
  "loading" | "birth" | "form" | "done" | "gone" | "reopen" | "offline";

type Props = {
  slug: string;
  clinicName: string;
  whatsapp: string | null;
  email: string | null;
};

export function FichaFlow({ slug, clinicName, whatsapp, email }: Props) {
  const [step, setStep] = useState<Step>("loading");
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const code = useRef("");

  useEffect(() => {
    const start = () => {
      const hash = window.location.hash.slice(1);
      if (hash) {
        code.current = hash;
        window.history.replaceState(null, "", window.location.pathname);
        setStep("birth");
      } else if (!code.current) {
        // Reloaded or came back: what the session of this phone has open.
        void readFichaAction(slug)
          .catch(() => "error" as const)
          .then((found) => {
            // A link opened meanwhile wins.
            if (code.current) return;
            if (found === "none") setStep("reopen");
            else if (found === "error") setStep("offline");
            else {
              setFicha(found);
              setStep("form");
            }
          });
      }
    };
    // After the router took over the history: before, it would put the code
    // back in the address.
    const timer = setTimeout(start, 0);
    window.addEventListener("hashchange", start);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", start);
    };
  }, [slug]);

  if (step === "loading") {
    return (
      <p role="status" className="text-muted-foreground">
        Carregando…
      </p>
    );
  }
  if (step === "offline") {
    return (
      <div className="grid gap-4">
        <Title>{OPEN_ERRORS.error}</Title>
        <Button type="button" onClick={() => window.location.reload()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (step === "birth") {
    return (
      <BirthStep
        open={(birthDate) => openFichaAction(slug, code.current, birthDate)}
        onOpen={(next) => {
          setFicha(next);
          setStep("form");
        }}
        onGone={() => setStep("gone")}
      />
    );
  }
  if (step === "form" && ficha) {
    return (
      <FichaForm
        ficha={ficha}
        save={(answers, submit) =>
          saveFichaAction(slug, ficha.tag, answers, submit)
        }
        onDone={() => setStep("done")}
        onGone={() => setStep("gone")}
      />
    );
  }
  return (
    <div className="grid gap-4">
      <Title>
        {step === "done"
          ? "Pronto! A clínica recebeu sua ficha."
          : step === "reopen"
            ? REOPEN
            : GONE}
      </Title>
      {whatsapp || email ? (
        <p>
          Fale com a {clinicName}:{" "}
          <a
            href={whatsapp ?? `mailto:${email}`}
            className="font-semibold underline underline-offset-4"
            {...(whatsapp
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {})}
          >
            {whatsapp ? "WhatsApp" : email}
          </a>
        </p>
      ) : null}
    </div>
  );
}

// Takes the focus when it appears or changes, so a screen reader and the
// keyboard start at the new part.
function Title({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
    window.scrollTo(0, 0);
  }, [children]);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className="font-heading text-2xl font-bold tracking-tight outline-none"
    >
      {children}
    </h1>
  );
}

function BirthStep({
  open,
  onOpen,
  onGone,
}: {
  open: (birthDate: string) => Promise<OpenResult>;
  onOpen: (ficha: Ficha) => void;
  onGone: () => void;
}) {
  const [birthDate, setBirthDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        if (!birthDate) {
          setError("Informe sua data de nascimento.");
          return;
        }
        startTransition(async () => {
          setError(null);
          let result: OpenResult;
          try {
            result = await open(birthDate);
          } catch {
            result = { ok: false, reason: "error" };
          }
          if (result.ok) onOpen(result.ficha);
          else if (result.reason === "gone") onGone();
          else setError(OPEN_ERRORS[result.reason]);
        });
      }}
    >
      <Title>Confirme sua data de nascimento</Title>
      <div className="grid gap-2">
        <Label htmlFor="birthDate">Data de nascimento</Label>
        <Input
          id="birthDate"
          type="date"
          autoComplete="bday"
          value={birthDate}
          onChange={(event) => setBirthDate(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "birthDate-error" : undefined}
        />
        <div role="alert">
          <FieldError id="birthDate-error" message={error ?? undefined} />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Abrindo…" : "Continuar"}
      </Button>
    </form>
  );
}

function FichaForm({
  ficha,
  save,
  onDone,
  onGone,
}: {
  ficha: Ficha;
  save: (answers: Answers, submit: boolean) => Promise<SaveStatus>;
  onDone: () => void;
  onGone: () => void;
}) {
  const { sections } = ficha.template;
  const [answers, setAnswers] = useState(ficha.answers);
  const [part, setPart] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const section = sections[part]!;
  const last = part === sections.length - 1;

  const next = () =>
    startTransition(async () => {
      setError(null);
      let status: SaveStatus;
      try {
        status = await save(answers, last);
      } catch {
        status = "error";
      }
      if (status === "submitted") onDone();
      else if (status === "gone") onGone();
      else if (status === "saved") setPart((value) => value + 1);
      else if (status === "invalid") {
        setError(
          last
            ? "Responda pelo menos uma pergunta antes de enviar."
            : "Alguma resposta não foi aceita. Confira e tente de novo.",
        );
      } else setError(NOT_SAVED);
    });

  return (
    <form
      noValidate
      className="grid min-w-0 gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) next();
      }}
    >
      <p className="rounded-2xl bg-muted p-4 text-sm">
        Suas respostas são vistas só pela equipe da clínica e pelo suporte da
        Zemana, quando necessário.{" "}
        <a
          href="/privacidade"
          target="_blank"
          rel="noopener"
          className="font-semibold underline underline-offset-4"
        >
          Privacidade
        </a>
      </p>
      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">
          Parte {part + 1} de {sections.length}
        </p>
        <Title>{section.title}</Title>
        {section.help ? (
          <p className="text-muted-foreground">{section.help}</p>
        ) : null}
      </div>
      {section.questions.map((question) => (
        <QuestionField
          key={question.id}
          question={question}
          value={answers[question.id]}
          // What is being sent must not change under the request.
          readOnly={pending}
          onChange={(value) =>
            setAnswers((current) => ({ ...current, [question.id]: value }))
          }
        />
      ))}
      <FormError message={error} />
      <div className="flex gap-3">
        {part > 0 ? (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              setError(null);
              setPart(part - 1);
            }}
          >
            Voltar
          </Button>
        ) : null}
        <Button type="submit" disabled={pending} className="flex-1">
          {pending ? "Salvando…" : last ? "Enviar" : "Continuar"}
        </Button>
      </div>
    </form>
  );
}
