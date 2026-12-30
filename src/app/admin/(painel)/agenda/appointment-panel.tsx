"use client";

import { DateTime } from "luxon";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useCallback, useEffect, useRef, useState } from "react";

import { Avatar, clientPhotoSrc } from "@/components/avatar";
import { FormError } from "@/components/form-message";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppointmentResult } from "@/modules/appointments/appointments";
import type { Warning } from "@/modules/appointments/rules";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

import { ReceiptForm } from "../financeiro/receipt-forms";
import { ReminderButton } from "../home/reminder-button";
import { StatusActions } from "./[id]/status-actions";
import { rescheduleAction } from "./actions";
import {
  loadAppointmentPanelAction,
  type AppointmentPanelData,
} from "./appointment-panel-action";
import { StatusBadge } from "./status-badge";

const LOAD_ERROR = "Não foi possível abrir o atendimento. Tente novamente.";
const SAVE_ERROR = "Não foi possível remarcar. Tente novamente.";

// The three shortcuts: same size, icon over the word.
const tileClass =
  "flex h-auto min-h-18 flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl border bg-card px-2 py-3 text-sm font-semibold text-foreground shadow-none transition-colors outline-none hover:border-primary/40 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-5 [&_svg]:text-primary-text";

function longDate(iso: string) {
  return DateTime.fromISO(iso, { zone: CLINIC_TIME_ZONE })
    .setLocale("pt-BR")
    .toFormat("cccc, d 'de' LLLL");
}

// The appointment clicked on the agenda, without leaving it: beside the grid
// on a computer, from the bottom on a phone. Mount it with the appointment's
// id as key; `onChanged` reloads the calendar behind it.
export function AppointmentPanel({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [data, setData] = useState<AppointmentPanelData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      const result = await loadAppointmentPanelAction(id);
      if (result.ok) {
        setData(result.data);
        setError(null);
      } else setError(result.formError);
    } catch {
      setError(LOAD_ERROR);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- it only sets state after the server answers
    void load();
  }, [load]);

  function changed() {
    onChanged();
    void load();
  }

  return (
    <Dialog.Root open onOpenChange={(open) => (open ? null : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-[sheet-fade_150ms_ease-out] bg-black/40 motion-reduce:animate-none" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            title.current?.focus();
          }}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] animate-[sheet-up_200ms_ease-out] flex-col rounded-t-3xl border-t bg-card text-card-foreground shadow-2xl outline-none motion-reduce:animate-none md:top-4 md:right-4 md:bottom-auto md:left-auto md:max-h-[calc(100dvh-2rem)] md:w-[25rem] md:animate-[sheet-side_200ms_ease-out] md:rounded-3xl md:border"
        >
          <header className="flex shrink-0 items-start gap-3 px-5 pt-5 pb-4 md:px-6 md:pt-6">
            {data ? (
              <Avatar
                name={data.patientName}
                seed={data.patientId}
                src={data.patientPhotoId && clientPhotoSrc(data.patientPhotoId)}
                className="size-12 text-base"
              />
            ) : null}
            <div className="grid min-w-0 flex-1 gap-1.5">
              <Dialog.Title
                ref={title}
                tabIndex={-1}
                className="font-heading text-xl leading-tight font-extrabold break-words outline-none"
              >
                {data?.patientName ?? "Atendimento"}
              </Dialog.Title>
              {data ? (
                <StatusBadge
                  status={data.status}
                  depositMinutesLeft={data.holdMinutes}
                  className="px-2.5 py-0.5 text-xs"
                />
              ) : null}
            </div>
            <Dialog.Close
              aria-label="Fechar"
              className="-mt-1.5 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
                className="size-5"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </Dialog.Close>
          </header>

          <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-5 pb-5 md:px-6">
            {data ? (
              <PanelBody data={data} changed={changed} />
            ) : error ? null : (
              <div role="status" className="grid gap-3">
                <span className="sr-only">Abrindo o atendimento...</span>
                {["h-11", "h-20", "h-28"].map((height) => (
                  <div
                    key={height}
                    aria-hidden="true"
                    className={`${height} animate-pulse rounded-xl bg-muted`}
                  />
                ))}
              </div>
            )}
            <FormError message={error} />
            {error ? (
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                onClick={() => void load()}
              >
                Tentar de novo
              </Button>
            ) : null}
          </div>
          <Link
            href={`/admin/agenda/${id}` as Route}
            className="flex min-h-13 shrink-0 items-center justify-between border-t px-5 pb-[env(safe-area-inset-bottom)] text-sm font-semibold text-primary-text outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset md:rounded-b-3xl md:px-6"
          >
            Abrir atendimento completo
            <Icon name="chevronRight" className="size-4" />
          </Link>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PanelBody({
  data,
  changed,
}: {
  data: AppointmentPanelData;
  changed: () => void;
}) {
  const facts = [
    `${data.durationMinutes} min`,
    data.professionalName,
    data.online ? "Marcado pelo site" : null,
  ].filter(Boolean);
  return (
    <>
      <div className="grid gap-3 rounded-2xl bg-muted/60 p-4">
        <p className="grid gap-0.5">
          <span className="text-sm text-muted-foreground first-letter:uppercase">
            {longDate(data.startsAt)}
          </span>
          <span className="font-heading text-2xl leading-tight font-extrabold text-primary-text tabular-nums">
            {data.startTime}–{data.endTime}
          </span>
        </p>
        <div className="grid gap-0.5 border-t border-primary/10 pt-3">
          <p className="leading-snug font-semibold break-words">
            {data.serviceText}
          </p>
          <p className="text-sm text-muted-foreground">{facts.join(" · ")}</p>
        </div>
        {data.patientReply ? (
          <p className="text-sm font-medium">
            {data.patientReply === "confirmed"
              ? "Confirmou pelo WhatsApp"
              : "Avisou que não pode vir"}
          </p>
        ) : null}
      </div>

      {data.alerts.length > 0 ? (
        <div className="grid gap-2 rounded-2xl bg-highlight p-4 text-sm text-highlight-foreground">
          <p className="font-bold">Informado na ficha</p>
          <ul className="grid list-disc gap-1 pl-5">
            {data.alerts.map((alert) => (
              <li key={alert} className="break-words">
                {alert}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Three equal shortcuts; the open form takes the line below. */}
      <div className="flex flex-wrap gap-2 *:[form]:basis-full">
        {data.whatsapp ? (
          <ReminderButton
            href={data.whatsapp.href}
            appointmentId={data.id}
            mark={data.whatsapp.mark}
            icon={<Icon name="chat" />}
            className={tileClass}
          />
        ) : null}
        <Link
          href={`/admin/pacientes/${data.patientId}` as Route}
          className={tileClass}
        >
          <Icon name="list" />
          Ver ficha
        </Link>
        {/* A new time from the server starts the form over. */}
        {data.editable ? (
          <Reschedule key={data.startsAt} data={data} changed={changed} />
        ) : null}
      </div>

      <section
        aria-label="O que fazer"
        className="grid gap-2 *:[button]:w-full"
      >
        {data.depositText ? (
          <p className="text-sm">{data.depositText}</p>
        ) : null}
        {data.paymentText ? (
          <p className="text-sm">{data.paymentText}</p>
        ) : null}
        {data.receive ? (
          <ReceiptForm
            appointmentId={data.id}
            defaultAmountCents={data.receive.amountCents}
            methods={data.receive.methods}
            today={data.receive.today}
            onSaved={changed}
          />
        ) : null}
        <StatusActions
          id={data.id}
          allowedTransitions={data.allowedTransitions}
          depositPending={data.holdMinutes !== undefined}
          depositCancel={data.depositCancel}
          inPanel
          onChanged={changed}
        />
      </section>
    </>
  );
}

// Another day or time for the same service, with the same rules (and
// warnings) as dragging the block on the grid.
function Reschedule({
  data,
  changed,
}: {
  data: AppointmentPanelData;
  changed: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(data.date);
  const [time, setTime] = useState(data.startTime);
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        className={`${tileClass} cursor-pointer`}
        onClick={() => setOpen(true)}
      >
        <Icon name="calendar" />
        Remarcar
      </button>
    );
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const start = DateTime.fromISO(`${date}T${time}`, {
      zone: CLINIC_TIME_ZONE,
    });
    if (!start.isValid) {
      setError("Escolha o dia e o horário.");
      return;
    }
    setSaving(true);
    setError(null);
    let result: AppointmentResult;
    try {
      result = await rescheduleAction({
        id: data.id,
        startsAt: start.toISO(),
        endsAt: start.plus({ minutes: data.durationMinutes }).toISO(),
        acknowledgeWarnings: warnings.length > 0,
      });
    } catch {
      result = { ok: false, formError: SAVE_ERROR };
    } finally {
      setSaving(false);
    }
    if (result.ok) {
      setOpen(false);
      changed();
      router.refresh();
      return;
    }
    if (warnings.length === 0 && result.warnings?.length) {
      setWarnings(result.warnings);
      return;
    }
    setWarnings([]);
    setError(
      result.formError ??
        Object.values(result.fieldErrors ?? {})[0] ??
        SAVE_ERROR,
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3">
      <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="painel-data">Data</Label>
          <DateInput
            id="painel-data"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setWarnings([]);
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="painel-horario">Horário</Label>
          <Input
            id="painel-horario"
            type="time"
            step={300}
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
              setWarnings([]);
            }}
          />
        </div>
      </div>
      {warnings.length > 0 ? (
        <div
          role="alert"
          className="rounded-lg border border-status-requested-border bg-status-requested p-3 text-sm text-status-requested-foreground"
        >
          <p className="font-semibold">Este horário tem avisos:</p>
          <ul className="list-disc pl-5">
            {warnings.map((warning) => (
              <li key={warning.code}>{warning.message}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          {saving
            ? "Salvando..."
            : warnings.length > 0
              ? "Remarcar mesmo assim"
              : "Salvar novo horário"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={() => setOpen(false)}
        >
          Voltar
        </Button>
      </div>
    </form>
  );
}
