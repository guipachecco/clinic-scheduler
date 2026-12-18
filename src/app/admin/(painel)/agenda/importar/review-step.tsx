"use client";

import { DateTime } from "luxon";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import type { ReviewRow as Row } from "@/modules/agenda-import/review";
import type { ImportResult } from "@/modules/agenda-import/run";
import { normalizeName } from "@/modules/patients/fields";
import type { ProfessionalOption } from "@/modules/professionals/professionals";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";
import { cn } from "@/lib/utils";

import { importAction, recheckAction } from "./actions";
import { Icon } from "./icons";
import {
  hourOf,
  ReviewRow,
  type Clash,
  type ServiceOption,
} from "./review-row";
import { CARD, StepHeader } from "./steps";

export type ReviewData = {
  rows: Row[];
  services: ServiceOption[];
  professionals: ProfessionalOption[];
  professionalId: string;
  total: number;
  truncated: boolean;
};

type Tab = "need" | "ready" | "out" | "all";

const STOP_WORDS = new Set(["de", "da", "do", "e", "com", "para"]);
const words = (text: string) =>
  normalizeName(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

const overlaps = (a: Row, b: Row) =>
  a.startsAt < b.endsAt && b.startsAt < a.endsAt;

// "6 horários dizem 'sobrancelha'": the word most rows without a service
// share that names a service, when 2 or more do.
function bulkSuggestion(rows: Row[], services: ServiceOption[]) {
  const byWord = new Map<string, { rows: Row[]; service: ServiceOption }>();
  for (const row of rows) {
    if (row.problem !== "missing_service") continue;
    for (const word of new Set(words(row.original))) {
      const service = services.find((s) => words(s.name).includes(word));
      if (!service) continue;
      const entry = byWord.get(word) ?? { rows: [], service };
      entry.rows.push(row);
      byWord.set(word, entry);
    }
  }
  const best = [...byWord.entries()].sort(
    (a, b) => b[1].rows.length - a[1].rows.length,
  )[0];
  return best && best[1].rows.length >= 2
    ? { word: best[0], ...best[1] }
    : null;
}

function dayTitle(iso: string) {
  const text = DateTime.fromISO(iso, { zone: CLINIC_TIME_ZONE })
    .setLocale("pt-BR")
    .toFormat("cccc, d 'de' LLLL")
    .replace("-feira", "");
  return text[0]!.toUpperCase() + text.slice(1);
}

// Tela 4, "Conferir": every event of the calendar, grouped by day, with what
// still needs her. Each fix goes back to the server (recheckAction), and the
// import sends the rows in the order they came.
export function ReviewStep({
  data,
  onDone,
}: {
  data: ReviewData;
  onDone: (
    result: Extract<ImportResult, { ok: true }>,
    rows: Row[],
    undoUntil: Date,
  ) => void;
}) {
  const [rows, setRows] = useState(data.rows);
  const [professionalId, setProfessionalId] = useState(data.professionalId);
  // Rows she chose to leave out (unticked or "Deixar … de fora").
  const [out, setOut] = useState<Set<string>>(() => new Set());
  const [tab, setTab] = useState<Tab>("need");
  const [openUid, setOpenUid] = useState<string | null>(null);
  const [reminders, setReminders] = useState(false);
  const [hideBulk, setHideBulk] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, startTransition] = useTransition();
  const { services } = data;

  // Sent rows are ticked unless she left them out; the server decides the rest.
  const outgoing = (list: Row[], left: Set<string>) =>
    list.map((r) => ({ ...r, checked: !left.has(r.uid) }));

  function recheck(list: Row[], left = out, pro = professionalId) {
    setRows(list);
    setOut(left);
    startTransition(async () => {
      const result = await recheckAction(outgoing(list, left), pro).catch(
        () => ({
          ok: false as const,
          formError: "Não foi possível conferir a lista. Tente novamente.",
        }),
      );
      startTransition(() => {
        if (result.ok) {
          setRows(result.rows);
          setMessage("");
        } else setMessage(result.formError);
      });
    });
  }

  const fixedOut = (r: Row) =>
    r.problem === "all_day" || r.problem === "already_imported";
  const isOut = (r: Row) => fixedOut(r) || out.has(r.uid);
  const willGo = (r: Row) => !isOut(r) && r.checked && r.problem === "none";

  // A clash shows on both rows: the one the server refused and the one it kept.
  function clashOf(row: Row): Clash | null {
    if (isOut(row)) return null;
    const range = (r: Row) => `${hourOf(r.startsAt)}–${hourOf(r.endsAt)}`;
    if (row.problem === "conflict") {
      const other = rows.find(
        (r) => r !== row && willGo(r) && overlaps(r, row),
      );
      return other
        ? { name: other.name, range: range(other) }
        : { name: row.conflictWith ?? "outro atendimento", range: null };
    }
    if (!willGo(row)) return null;
    const loser = rows.find(
      (r) => r.problem === "conflict" && !isOut(r) && overlaps(r, row),
    );
    return loser ? { name: loser.name, range: range(loser) } : null;
  }

  const clashes = new Map(rows.map((r) => [r.uid, clashOf(r)]));
  const need = rows.filter(
    (r) => !isOut(r) && (r.problem !== "none" || clashes.get(r.uid)),
  );
  const ready = rows.filter(
    (r) => !isOut(r) && r.problem === "none" && !clashes.get(r.uid),
  );
  const outRows = rows.filter(isOut);
  const going = rows.filter(willGo);
  const lists: Record<Tab, Row[]> = {
    need,
    ready,
    out: outRows,
    all: rows,
  };
  const shown = lists[tab];

  const newNames = new Set(
    going.filter((r) => !r.patientId).map((r) => normalizeName(r.name)),
  );
  const known = new Set(
    going.flatMap((r) => (r.patientId ? [r.patientId] : [])),
  );
  const withoutPhone = new Set(
    going
      .filter((r) => !r.patientId && !r.phone)
      .map((r) => normalizeName(r.name)),
  );
  const withPhone = new Set(going.filter((r) => r.phone).map((r) => r.phone))
    .size;
  const bulk = hideBulk ? null : bulkSuggestion(need, services);

  function save(updated: Row) {
    const left = new Set(out);
    left.delete(updated.uid);
    setOpenUid(null);
    recheck(
      rows.map((r) => (r.uid === updated.uid ? updated : r)),
      left,
    );
  }

  function leave(row: Row, gone: boolean) {
    const left = new Set(out);
    if (gone) left.add(row.uid);
    else left.delete(row.uid);
    recheck(rows, left);
  }

  function applyBulk() {
    if (!bulk) return;
    const uids = new Set(bulk.rows.map((r) => r.uid));
    recheck(
      rows.map((r) =>
        uids.has(r.uid) ? { ...r, serviceId: bulk.service.id } : r,
      ),
    );
  }

  function submit() {
    // Undo stays open 24 h from the server's clock, which is after this one.
    const undoUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);
    startTransition(async () => {
      const sent = rows.map((r) => ({ ...r, checked: willGo(r) }));
      const result = await importAction({
        rows: sent,
        professionalId,
        reminders,
      }).catch(() => ({
        ok: false as const,
        formError: "Não foi possível importar. Nada entrou na sua agenda.",
      }));
      startTransition(() => {
        if (result.ok) onDone(result, sent, undoUntil);
        else setMessage(result.formError);
      });
    });
  }

  // Grouped by day, in time order, keeping each row's own index.
  const days = new Map<string, Row[]>();
  for (const row of [...shown].sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  )) {
    const key = dayTitle(row.startsAt);
    days.set(key, [...(days.get(key) ?? []), row]);
  }

  const importLabel = `Importar ${going.length}`;
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "need", label: "Precisa de você", count: need.length },
    { id: "ready", label: "Prontos", count: ready.length },
    { id: "out", label: "Fora", count: outRows.length },
    { id: "all", label: "Todos", count: rows.length },
  ];

  return (
    <div className="grid gap-6 max-lg:pb-20">
      <StepHeader step={2} title="Confira antes de importar">
        Achamos {rows.length === 1 ? "1 horário" : `${rows.length} horários`} de
        hoje em diante.{" "}
        {need.length > 0
          ? `A gente já preencheu o que deu. Só falta você olhar ${need.length}.`
          : "Está tudo pronto para entrar."}
        {data.truncated
          ? ` Sua agenda tem ${data.total} horários nos próximos 90 dias: trouxemos os ${rows.length} primeiros.`
          : ""}
      </StepHeader>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="grid min-w-0 gap-4">
          {data.professionals.length > 1 ? (
            <div className="grid gap-2 sm:max-w-sm">
              <Label htmlFor="importar-profissional">
                De quem é esta agenda?
              </Label>
              <NativeSelect
                id="importar-profissional"
                value={professionalId}
                disabled={busy}
                onChange={(event) => {
                  setProfessionalId(event.target.value);
                  recheck(rows, out, event.target.value);
                }}
              >
                {data.professionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}

          <div
            role="tablist"
            aria-label="Horários"
            className="flex gap-1 overflow-x-auto rounded-[14px] bg-muted p-1"
          >
            {tabs.map((item) => {
              const on = tab === item.id;
              const alert = item.id === "need" && item.count > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:h-9",
                    on &&
                      "bg-card font-bold text-primary shadow-[0_1px_3px_rgb(20_3_58/0.12)]",
                  )}
                >
                  {item.label}
                  <b
                    className={cn(
                      "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground/7 px-1.5 text-[11px] text-foreground",
                      on && "bg-highlight text-highlight-foreground",
                      alert && "bg-[#b3261e] text-white",
                    )}
                  >
                    {item.count}
                  </b>
                </button>
              );
            })}
          </div>

          {bulk && tab === "need" ? (
            <div className="flex items-start gap-3 rounded-[18px] border border-primary/14 bg-primary/5 px-4 py-3.5">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-highlight text-highlight-foreground">
                <Icon name="spark" size={18} stroke={2.2} />
              </span>
              <div className="grid flex-1 gap-2">
                <p className="text-sm">
                  <b>
                    {bulk.rows.length} horários dizem “{bulk.word}”.
                  </b>{" "}
                  Usar <b>{bulk.service.name}</b> em todos?
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="px-4"
                    disabled={busy}
                    onClick={applyBulk}
                  >
                    Usar nos {bulk.rows.length}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="px-4"
                    onClick={() => setHideBulk(true)}
                  >
                    Escolher um por um
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          <p role="status" className="text-sm text-destructive empty:hidden">
            {message}
          </p>

          <div role="tabpanel" aria-busy={busy}>
            {shown.length === 0 ? (
              <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
                {tab === "need"
                  ? "Nada precisa de você. Pode importar."
                  : "Nenhum horário aqui."}
              </p>
            ) : (
              [...days.entries()].map(([day, list]) => (
                <section key={day} aria-label={day}>
                  <h3 className="sticky top-0 z-[2] flex items-baseline justify-between bg-background px-0.5 pt-2.5 pb-1.5 text-[13px] font-bold max-md:top-[52px]">
                    {day}
                    <span className="font-medium text-muted-foreground">
                      {list.length === 1
                        ? "1 horário"
                        : `${list.length} horários`}
                    </span>
                  </h3>
                  <div className="grid gap-2">
                    {list.map((row) => (
                      <ReviewRow
                        key={row.uid}
                        row={row}
                        services={services}
                        open={openUid === row.uid}
                        isOut={isOut(row)}
                        isNew={
                          !row.patientId && row.problem !== "choose_patient"
                        }
                        clash={clashes.get(row.uid) ?? null}
                        busy={busy}
                        onOpen={() => setOpenUid(row.uid)}
                        onClose={() => setOpenUid(null)}
                        onSave={save}
                        onToggle={(checked) => leave(row, !checked)}
                        onLeaveOut={() => leave(row, true)}
                      />
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>

          {tab === "need" && need.length > 0 && ready.length > 0 ? (
            <p className="text-center text-sm text-muted-foreground">
              {ready.length === 1
                ? "O outro já está pronto."
                : `Os outros ${ready.length} já estão prontos.`}{" "}
              <button
                type="button"
                onClick={() => setTab("ready")}
                className="cursor-pointer font-semibold text-primary underline underline-offset-4"
              >
                Ver prontos
              </button>
            </p>
          ) : null}
        </div>

        <aside
          aria-label="Resumo"
          className={cn(CARD, "grid gap-3.5 p-5 lg:sticky lg:top-6")}
        >
          <h2 className="font-heading text-lg font-bold">
            Vai entrar na agenda
          </h2>
          <dl className="grid gap-2 text-sm">
            {[
              ["Atendimentos", `${going.length} de ${rows.length}`],
              ["Clientes novas", newNames.size],
              ["Clientes que você já tinha", known.size],
              ["Sem telefone", withoutPhone.size],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-start justify-between gap-3 rounded-xl border p-3">
            <div>
              <Label htmlFor="importar-lembrete" className="text-sm font-bold">
                Lembrete pelo WhatsApp
              </Label>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {withPhone === 0
                  ? "Ninguém desta lista tem telefone ainda."
                  : `Para ${withPhone === 1 ? "a 1" : `as ${withPhone}`} com telefone. R$ 0,17 cada.`}
              </p>
            </div>
            <Switch
              id="importar-lembrete"
              className="mt-1"
              checked={reminders}
              onCheckedChange={setReminders}
            />
          </div>
          <Button
            type="button"
            className="hidden w-full lg:inline-flex"
            disabled={busy || going.length === 0}
            onClick={submit}
          >
            {importLabel} {going.length === 1 ? "atendimento" : "atendimentos"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Nenhuma mensagem sai agora. Dá para desfazer em 24 horas.
          </p>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-16 z-[25] flex items-center justify-between gap-3 border-t bg-card px-4 py-3 shadow-[0_-10px_30px_-20px_rgba(20,3,58,0.5)] md:bottom-0 md:left-60 lg:hidden">
        <p className="text-sm leading-tight">
          <b>
            {going.length} de {rows.length}
          </b>{" "}
          vão entrar
          <br />
          <span className="text-muted-foreground">
            {need.length === 1
              ? "1 precisa de você"
              : `${need.length} precisam de você`}
          </span>
        </p>
        <Button
          type="button"
          disabled={busy || going.length === 0}
          onClick={submit}
        >
          {importLabel}
        </Button>
      </div>
    </div>
  );
}
