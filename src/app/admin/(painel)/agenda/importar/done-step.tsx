"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { askConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { ReviewRow as Row } from "@/modules/agenda-import/review";
import type { ImportResult } from "@/modules/agenda-import/run";
import { cn } from "@/lib/utils";

import { AgendaCalendar, type BusinessHoursInterval } from "../agenda-calendar";
import { undoAction } from "./actions";
import { deadlineText, undoSentences, type Undone } from "./undo-text";
import { Icon } from "./icons";
import { plural, StepHeader } from "./steps";

export type CalendarGrid = {
  slotMinTime: string;
  slotMaxTime: string;
  slotStepMinutes: number;
  businessHours: BusinessHoursInterval[];
};

const UNDO_FAILED: Record<string, string> = {
  not_found: "Essa importação não foi encontrada.",
  expired: "O prazo de 24 horas para desfazer acabou.",
  already_undone: "Essa importação já foi desfeita.",
};

// "Desfazer importação" with its deadline: asks first, then hands the result
// over (the done screen shows it, the Agenda refreshes).
export function UndoImport({
  importId,
  undoUntil,
  className,
  onUndone,
}: {
  importId: string;
  undoUntil: Date;
  className?: string;
  onUndone: (result: Undone) => void;
}) {
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();
  return (
    <div className={cn("grid gap-2", className)}>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={busy}
        onClick={async () => {
          const sure = await askConfirm({
            title: "Desfazer importação?",
            description:
              "Os atendimentos que entraram e continuam iguais saem da agenda, com as clientes novas que não têm mais nada. O que já mudou fica.",
            confirmLabel: "Desfazer importação",
            destructive: true,
          });
          if (!sure) return;
          startTransition(async () => {
            const result = await undoAction(importId).catch(() => ({
              ok: false as const,
              formError: "Não foi possível desfazer. Tente novamente.",
            }));
            startTransition(() => {
              if (result.ok) onUndone(result);
              else
                setError(
                  "formError" in result
                    ? result.formError
                    : UNDO_FAILED[result.reason]!,
                );
            });
          });
        }}
      >
        Desfazer importação
      </Button>
      {error ? (
        <p role="alert" className="text-center text-sm text-destructive">
          {error}
        </p>
      ) : (
        <p className="text-center text-xs text-muted-foreground">
          {deadlineText(undoUntil)}
        </p>
      )}
    </div>
  );
}

// The Agenda's shortcut while the newest import can still be undone.
export function UndoShortcut({
  importId,
  imported,
  undoUntil,
}: {
  importId: string;
  imported: number;
  undoUntil: string;
}) {
  const router = useRouter();
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
      <p className="text-sm">
        <b>
          Você importou {plural(imported, "atendimento", "atendimentos")} do
          celular.
        </b>{" "}
        Se algo não ficou certo, dá para desfazer.
      </p>
      <UndoImport
        importId={importId}
        undoUntil={new Date(undoUntil)}
        className="w-full sm:w-auto"
        onUndone={(result) => {
          const { title, lines } = undoSentences(result);
          toast.success(`${title}.`, { description: lines.join(" ") });
          router.refresh();
        }}
      />
    </section>
  );
}

function Stat({
  lead,
  label,
  value,
  hint,
  i,
}: {
  lead?: boolean;
  label: string;
  value: number;
  hint: string;
  i: number;
}) {
  return (
    <li
      style={{ "--i": i } as React.CSSProperties}
      className={cn(
        "corte-card corte-rise grid gap-1 rounded-2xl border bg-card p-4",
        lead && "corte-lead",
      )}
    >
      <span className="flex items-center justify-between pr-4 text-sm font-medium text-muted-foreground">
        {label}
      </span>
      <span className="font-heading text-[28px] leading-none font-extrabold [font-stretch:78%]">
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </li>
  );
}

function Todo({
  href,
  title,
  hint,
}: {
  href?: Route;
  title: string;
  hint: string;
}) {
  const body: ReactNode = (
    <>
      <span
        aria-hidden="true"
        className="size-[22px] shrink-0 rounded-[7px] border-2 border-border"
      />
      <span className="grid flex-1 gap-0.5">
        <b className="text-sm">{title}</b>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </>
  );
  const box = "flex items-center gap-3 rounded-2xl border bg-card px-3.5 py-3";
  return href ? (
    <Link href={href} className={cn(box, "hover:border-primary/40")}>
      {body}
      <Icon name="chevron" size={16} className="text-muted-foreground" />
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

// Tela 5, "Pronto": the numbers, the week with what came in, what is left to
// do and the undo button with its deadline.
export function DoneStep({
  result,
  rows,
  undoUntil,
  grid,
  fromICloud,
  onRetry,
}: {
  result: Extract<ImportResult, { ok: true }>;
  rows: Row[];
  undoUntil: Date;
  grid: CalendarGrid;
  fromICloud: boolean;
  onRetry: (rows: Row[]) => void;
}) {
  const [undone, setUndone] = useState<Undone | null>(null);
  const firstDay = rows
    .filter((r) => r.checked)
    .map((r) => r.startsAt)
    .sort()[0];
  const failed = result.failed.length;
  const summary = undone ? undoSentences(undone) : null;

  return (
    <div className="grid gap-6">
      <StepHeader step={3} />
      <section className="relative overflow-hidden rounded-[1.5rem] bg-[var(--noite)] px-6 py-7 text-white">
        <span
          aria-hidden="true"
          className="absolute -inset-x-[10%] -bottom-[38px] h-[70px] -skew-y-6 bg-highlight"
        />
        <div className="relative z-10 grid gap-3 pb-6">
          <span className="corte-rise inline-flex size-14 items-center justify-center rounded-full bg-highlight text-highlight-foreground">
            <Icon name={undone ? "arrowDown" : "check"} size={28} stroke={3} />
          </span>
          <h1 className="font-heading text-[30px] leading-tight font-extrabold [font-stretch:78%] md:text-[40px]">
            {summary
              ? "Importação desfeita"
              : `${plural(result.imported, "atendimento", "atendimentos")} na sua agenda`}
            <span aria-hidden="true" className="corte-dot">
              .
            </span>
          </h1>
          {summary ? (
            <div
              role="status"
              className="grid max-w-[52ch] gap-1 text-white/80"
            >
              <p>{summary.title}.</p>
              {summary.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          ) : (
            <p className="max-w-[52ch] text-white/80">
              Todos confirmados, com cliente e serviço. A partir de agora,
              marque pela Zemana.
            </p>
          )}
        </div>
      </section>

      {failed > 0 && !undone ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b3261e]/40 bg-card px-4 py-3 text-sm"
        >
          <p>
            <b>
              {failed === 1
                ? "1 horário não entrou."
                : `${failed} horários não entraram.`}
            </b>{" "}
            Alguém marcou no mesmo horário enquanto você conferia.
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-10"
            onClick={() => onRetry(result.failed)}
          >
            Conferir {failed === 1 ? "esse" : `esses ${failed}`}
          </Button>
        </div>
      ) : null}

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          lead
          label="Importados"
          value={result.imported}
          hint="atendimentos"
          i={0}
        />
        <Stat
          label="Clientes novas"
          value={result.newPatients}
          hint="na sua lista"
          i={1}
        />
        <Stat
          label="Sem telefone"
          value={result.withoutPhone}
          hint="sem lembrete por enquanto"
          i={2}
        />
        <Stat
          label="Ficaram de fora"
          value={result.skipped + failed}
          hint="você escolheu"
          i={3}
        />
      </ul>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="grid min-w-0 gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold">Sua semana</h2>
            <Link
              href="/admin/agenda"
              className="text-sm font-semibold text-primary underline underline-offset-4"
            >
              Abrir agenda
            </Link>
          </div>
          <AgendaCalendar
            {...grid}
            canCreate={false}
            // Remounted after undo so the grid reloads without them.
            key={undone ? "undone" : "done"}
            readOnly={{
              initialDate: firstDay ?? new Date().toISOString(),
              highlightImportId: result.importId,
            }}
          />
        </section>
        <aside className="grid content-start gap-3">
          <h2 className="text-[17px] font-bold">Falta pouco</h2>
          <div className="grid gap-2">
            {fromICloud ? (
              <Todo
                title="Desligar o Calendário Público"
                hint="No iPhone, para ninguém ver sua agenda"
              />
            ) : null}
            {result.withoutPhone > 0 ? (
              <Todo
                href="/admin/pacientes"
                title={`Completar ${plural(result.withoutPhone, "telefone", "telefones")}`}
                hint="Para elas receberem lembrete"
              />
            ) : null}
            <Todo
              href="/admin/pagina"
              title="Divulgar seu link"
              hint="As clientes marcam sozinhas"
            />
          </div>
          {undone ? null : (
            <UndoImport
              importId={result.importId}
              undoUntil={undoUntil}
              onUndone={setUndone}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
