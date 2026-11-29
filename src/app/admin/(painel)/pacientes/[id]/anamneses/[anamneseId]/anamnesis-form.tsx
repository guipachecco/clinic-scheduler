"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";

import { FieldError, FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  answersSchema,
  LONG_MAX,
  TEXT_MAX,
  type Answers,
} from "@/modules/anamnesis/fields";
import type { AnamnesisTemplate, Question } from "@/modules/anamnesis/template";

import {
  deleteAnamnesisAction,
  saveAnamnesisAction,
  setStatusAction,
  type SaveResult,
} from "../actions";
import { rememberSaved, startingPoint } from "../latest";
import { askConfirm } from "@/components/confirm-dialog";

// The anamnesis form. Drafts live only on the server: nothing is written to
// localStorage, sessionStorage or IndexedDB (the phone may be shared). Every
// save carries the version the screen holds (expectedUpdatedAt), and saves run
// one at a time, each with the version the previous one returned. What each
// save stored is also kept in memory (../latest.ts) for the browser's back and
// forward buttons.

type Status = "in_progress" | "completed";

const AUTOSAVE_MS = 3_000;

const MESSAGES = {
  session:
    "Sua sessão expirou. Entre de novo em outra aba e depois clique em Salvar.",
  conflict:
    "Esta anamnese foi alterada em outro aparelho. Copie o que digitou e recarregue a página.",
  error: "Não foi possível salvar. Tente novamente.",
} as const;

const STATUS_LABELS: Record<Status, string> = {
  in_progress: "Em andamento",
  completed: "Concluída",
};

const timeFormat = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
});

type Props = {
  patientId: string;
  id: string;
  template: AnamnesisTemplate;
  initialAnswers: Answers;
  initialTakenOn: string;
  initialStatus: Status;
  initialUpdatedAt: string;
  today: string;
};

export function AnamnesisForm({
  patientId,
  id,
  template,
  initialAnswers,
  initialTakenOn,
  initialStatus,
  initialUpdatedAt,
  today,
}: Props) {
  // Back and forward bring the props of the first visit: start from what
  // this tab stored since, when it is newer.
  const [start] = useState(() =>
    startingPoint(id, {
      updatedAt: initialUpdatedAt,
      answers: initialAnswers,
      takenOn: initialTakenOn,
      status: initialStatus,
    }),
  );
  const [answers, setAnswers] = useState<Answers>(start.answers);
  // Which sections open folded: decided once, so a section does not close
  // under her while she fills its last question.
  const [initiallyComplete] = useState(() =>
    Object.fromEntries(
      template.sections.map((section) => [
        section.id,
        section.questions.every((question) =>
          isAnswered(start.answers[question.id]),
        ),
      ]),
    ),
  );
  const [takenOn, setTakenOn] = useState(start.takenOn);
  const [status, setStatus] = useState<Status>(start.status);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [takenOnError, setTakenOnError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [deleting, startDelete] = useTransition();
  const router = useRouter();

  // What the next save sends, read outside React renders.
  const latest = useRef({ answers: start.answers, takenOn: start.takenOn });
  // What the server holds, as far as this screen knows: its version, the
  // last answers stored and the status.
  const version = useRef(start.updatedAt);
  const stored = useRef(start);
  // Each change bumps `revision`; `savedRevision` is the last one stored.
  const revision = useRef(0);
  const savedRevision = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // No more saves from this screen: deleted, or left without saving.
  const closed = useRef(false);
  // The last save tried before leaving through a link failed.
  const leaveFailed = useRef(false);

  const schema = useMemo(() => answersSchema(template), [template]);
  const pdfUrl = `/admin/pacientes/${patientId}/anamneses/${id}/pdf`;

  // Runs `task` after everything queued before it, so only one request is in
  // flight and each uses the version the previous one returned.
  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(task);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const save = useCallback((): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    return enqueue(async () => {
      if (closed.current) return false;
      const rev = revision.current;
      if (rev === savedRevision.current) return true;
      const input = { ...latest.current, expectedUpdatedAt: version.current };
      if (!schema.safeParse(input.answers).success) {
        setMessage("Há respostas inválidas.");
        return false;
      }
      setSaving(true);
      let result: SaveResult;
      try {
        result = await saveAnamnesisAction(patientId, id, input);
      } catch {
        result = { ok: false, reason: "error" };
      }
      setSaving(false);
      if (result.ok) {
        version.current = result.updatedAt;
        stored.current = {
          ...stored.current,
          updatedAt: result.updatedAt,
          answers: input.answers,
          takenOn: input.takenOn,
        };
        rememberSaved(patientId, id, stored.current);
        savedRevision.current = rev;
        leaveFailed.current = false;
        setSavedAt(new Date());
        setMessage(null);
        setTakenOnError(undefined);
        setDirty(revision.current !== rev);
        return true;
      }
      if (result.reason === "invalid") {
        setTakenOnError(result.fieldErrors?.takenOn);
        setMessage(
          result.fieldErrors?.answers ??
            (result.fieldErrors?.takenOn ? null : MESSAGES.error),
        );
      } else {
        setMessage(MESSAGES[result.reason]);
      }
      return false;
    });
  }, [enqueue, schema, patientId, id]);

  const markChanged = () => {
    revision.current += 1;
    setDirty(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void save();
    }, AUTOSAVE_MS);
  };

  const setAnswer = (questionId: string, value: string | string[]) => {
    const next = { ...latest.current.answers, [questionId]: value };
    latest.current = { ...latest.current, answers: next };
    setAnswers(next);
    markChanged();
  };

  const changeTakenOn = (value: string) => {
    latest.current = { ...latest.current, takenOn: value };
    setTakenOn(value);
    markChanged();
  };

  useEffect(() => {
    const unsaved = () =>
      !closed.current && revision.current !== savedRevision.current;
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && unsaved()) void save();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!unsaved()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      // Leaving through a link of the panel: save what is left.
      if (unsaved()) void save();
      else if (timer.current) clearTimeout(timer.current);
    };
  }, [save]);

  // Links of the panel (Voltar à ficha, the menu) navigate without unloading
  // the page, so beforeunload does not cover them: with unsaved changes the
  // click waits for the save and stays on the page when it fails. Clicking
  // again after a failed save asks before leaving.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target && link.target !== "_self") return;
      if (link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // The section index only jumps within the page.
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash
      ) {
        return;
      }
      if (closed.current || revision.current === savedRevision.current) {
        return;
      }
      event.preventDefault();
      if (leaveFailed.current) {
        void askConfirm({
          title: "Sair sem salvar?",
          description:
            "O que você digitou depois do último salvamento será perdido.",
          confirmLabel: "Sair sem salvar",
          destructive: true,
        }).then((sure) => {
          if (!sure) return;
          closed.current = true;
          router.push((url.pathname + url.search + url.hash) as Route);
        });
        return;
      }
      void save().then((ok) => {
        if (ok) router.push((url.pathname + url.search + url.hash) as Route);
        else leaveFailed.current = true;
      });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router, save]);

  const changeStatus = (next: Status) => {
    setBusy(true);
    void enqueue(async () => {
      let result;
      try {
        result = await setStatusAction(patientId, id, next, version.current);
      } catch {
        result = { ok: false as const, reason: "error" as const };
      }
      if (result.ok) {
        // The status change is a new version too.
        version.current = result.updatedAt;
        stored.current = {
          ...stored.current,
          updatedAt: result.updatedAt,
          status: next,
        };
        rememberSaved(patientId, id, stored.current);
        setStatus(next);
      } else {
        setMessage(
          result.reason === "session" || result.reason === "conflict"
            ? MESSAGES[result.reason]
            : "Não foi possível mudar a situação. Tente novamente.",
        );
      }
    }).finally(() => setBusy(false));
  };

  const generatePdf = async () => {
    setBusy(true);
    const ok = await save();
    setBusy(false);
    if (!ok) return;
    // The route answers with Content-Disposition: attachment, so the page
    // stays and the file downloads.
    const link = document.createElement("a");
    link.href = pdfUrl;
    link.click();
  };

  const remove = async () => {
    const sure = await askConfirm({
      title: "Excluir esta anamnese?",
      description: "Não dá para desfazer.",
      confirmLabel: "Excluir",
      destructive: true,
    });
    if (!sure) return;
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    startDelete(async () => {
      await enqueue(async () => {
        closed.current = true;
        let result;
        try {
          // Redirects to the patient's record on success.
          result = await deleteAnamnesisAction(patientId, id);
        } catch {
          result = { ok: false as const, reason: "error" as const };
        }
        if (result && !result.ok) {
          closed.current = false;
          setMessage(
            result.reason === "session"
              ? MESSAGES.session
              : "Não foi possível excluir. Tente novamente.",
          );
        }
      });
    });
  };

  const saveState = saving
    ? "Salvando…"
    : dirty
      ? "Alterações não salvas"
      : savedAt
        ? `Salvo às ${timeFormat.format(savedAt)}`
        : "";
  const disabled = busy || deleting;

  return (
    <form
      className="grid min-w-0 gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm md:p-5 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-2">
            <Label htmlFor="takenOn">Data da anamnese</Label>
            <Input
              id="takenOn"
              type="date"
              className="w-auto"
              value={takenOn}
              max={today}
              onChange={(event) => changeTakenOn(event.target.value)}
              aria-invalid={takenOnError ? true : undefined}
              aria-describedby={takenOnError ? "takenOn-error" : undefined}
            />
            <FieldError id="takenOn-error" message={takenOnError} />
          </div>
          <p className="flex items-center gap-2 pb-2">
            <span className="sr-only">Situação:</span>
            <StatusTag status={status} />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit">Salvar</Button>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() =>
              changeStatus(status === "completed" ? "in_progress" : "completed")
            }
          >
            {status === "completed" ? "Reabrir" : "Marcar como concluída"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => void generatePdf()}
          >
            Gerar PDF
          </Button>
        </div>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {saveState}
        </p>
        <FormError message={message} />
      </div>

      <div className="grid gap-3">
        {template.sections.map((section, index) => {
          const total = section.questions.length;
          const answered = section.questions.filter((question) =>
            isAnswered(answers[question.id]),
          ).length;
          const complete = answered === total;
          return (
            <details
              key={section.id}
              id={`secao-${section.id}`}
              // Sections already filled in start folded; the rest is open.
              open={!initiallyComplete[section.id]}
              className="group min-w-0 scroll-mt-4 rounded-2xl border bg-card"
            >
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:px-5 [&::-webkit-details-marker]:hidden">
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex size-8 shrink-0 items-center justify-center rounded-full font-heading text-sm font-extrabold",
                    complete
                      ? "bg-primary text-primary-foreground"
                      : answered > 0
                        ? "bg-highlight text-highlight-foreground"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 font-heading text-lg leading-snug font-semibold break-words">
                  {section.title}
                </span>
                {complete ? (
                  <span className="shrink-0 rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">
                    Preenchida
                  </span>
                ) : (
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {answered} de {total}
                  </span>
                )}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div className="grid gap-5 border-t px-4 pt-4 pb-5 md:px-5">
                {section.help ? (
                  <p className="text-sm text-muted-foreground">
                    {section.help}
                  </p>
                ) : null}
                {section.questions.map((question) => (
                  <QuestionField
                    key={question.id}
                    question={question}
                    value={answers[question.id]}
                    onChange={(value) => setAnswer(question.id, value)}
                  />
                ))}
              </div>
            </details>
          );
        })}
      </div>

      <div className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm md:p-5 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit">Salvar</Button>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="text-destructive"
            onClick={remove}
          >
            Excluir anamnese
          </Button>
        </div>
      </div>
    </form>
  );
}

function isAnswered(value: string | string[] | undefined): boolean {
  return Array.isArray(value) ? value.length > 0 : Boolean(value?.trim());
}

function StatusTag({ status }: { status: Status }) {
  return (
    <span
      className={cn(
        "rounded-full px-3 py-1 text-xs font-bold",
        status === "completed"
          ? "bg-primary text-primary-foreground"
          : "bg-brand-accent text-brand-accent-foreground",
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

// An option drawn as a pill. The real checkbox or radio covers the pill,
// transparent, so it keeps its label, keyboard and screen reader behavior.
function OptionPill({
  id,
  type,
  name,
  label,
  checked,
  onChange,
}: {
  id: string;
  type: "checkbox" | "radio";
  name?: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="relative inline-flex min-h-11 cursor-pointer items-center rounded-full border bg-muted/40 px-4 text-sm leading-snug break-words has-checked:border-highlight has-checked:bg-highlight has-checked:font-semibold has-checked:text-highlight-foreground has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
    >
      <input
        id={id}
        type={type}
        name={name}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

function QuestionField({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
}) {
  const fieldId = `q-${question.id}`;
  const helpId = question.help ? `${fieldId}-help` : undefined;
  const help = question.help ? (
    <p id={helpId} className="text-sm text-muted-foreground">
      {question.help}
    </p>
  ) : null;

  if (question.type === "multi" || question.type === "single") {
    const selected =
      question.type === "multi"
        ? Array.isArray(value)
          ? value
          : []
        : typeof value === "string" && value
          ? [value]
          : [];
    return (
      <fieldset className="grid min-w-0 gap-2" aria-describedby={helpId}>
        <legend className="mb-2 text-sm leading-snug font-medium break-words">
          {question.label}
        </legend>
        {help}
        <div className="flex flex-wrap gap-2">
          {question.options.map((option) => (
            <OptionPill
              key={option.value}
              id={`${fieldId}-${option.value}`}
              type={question.type === "multi" ? "checkbox" : "radio"}
              name={question.type === "single" ? fieldId : undefined}
              label={option.label}
              checked={selected.includes(option.value)}
              onChange={(checked) =>
                question.type === "multi"
                  ? onChange(
                      checked
                        ? [...selected, option.value]
                        : selected.filter((v) => v !== option.value),
                    )
                  : onChange(option.value)
              }
            />
          ))}
          {question.type === "single" && selected.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 text-muted-foreground"
              onClick={() => onChange("")}
            >
              Limpar
            </Button>
          ) : null}
        </div>
      </fieldset>
    );
  }

  const text = typeof value === "string" ? value : "";
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={fieldId} className="leading-snug break-words">
        {question.label}
      </Label>
      {help}
      {question.type === "long" ? (
        <Textarea
          id={fieldId}
          value={text}
          maxLength={LONG_MAX}
          aria-describedby={helpId}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          id={fieldId}
          value={text}
          maxLength={TEXT_MAX}
          aria-describedby={helpId}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}
