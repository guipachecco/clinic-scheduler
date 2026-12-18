"use client";

import { DateTime } from "luxon";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { ReviewRow as Row } from "@/modules/agenda-import/review";
import { cn } from "@/lib/utils";
import {
  formatBrPhoneInput,
  formatStoredPhone,
  normalizeBrPhone,
} from "@/modules/patients/fields";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

import { Icon } from "./icons";
import { PILL, PILL_TONES } from "./steps";

export type ServiceOption = { id: string; name: string };

// The other side of a clash: a row of this list (with its times) or an
// appointment already in the agenda (name only).
export type Clash = { name: string; range: string | null };

const local = (iso: string) =>
  DateTime.fromISO(iso, { zone: CLINIC_TIME_ZONE });
export const hourOf = (iso: string) => local(iso).toFormat("HH:mm");

const AMBER = "font-semibold text-[#8a6400]";

function serviceLine(row: Row, services: ServiceOption[]): ReactNode {
  switch (row.problem) {
    case "missing_service":
      return <span className={AMBER}>Falta escolher o serviço</span>;
    case "missing_name":
      return <span className={AMBER}>Falta o nome da cliente</span>;
    case "choose_patient":
      return <span className={AMBER}>Mais de uma cliente com esse nome</span>;
    case "all_day":
      return "Dia inteiro: não vira atendimento";
    case "already_imported":
      return "Já está na sua agenda";
    default:
      return services.find((s) => s.id === row.serviceId)?.name ?? "";
  }
}

// One event of the review list: tick to import, tap to fix in place.
export function ReviewRow({
  row,
  services,
  open,
  isOut,
  isNew,
  clash,
  busy,
  onOpen,
  onClose,
  onSave,
  onToggle,
  onLeaveOut,
}: {
  row: Row;
  services: ServiceOption[];
  open: boolean;
  isOut: boolean;
  isNew: boolean;
  clash: Clash | null;
  busy: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSave: (row: Row) => void;
  onToggle: (checked: boolean) => void;
  onLeaveOut: () => void;
}) {
  const fixed = row.problem === "all_day" || row.problem === "already_imported";
  const attention = [
    "missing_service",
    "missing_name",
    "choose_patient",
  ].includes(row.problem);
  const start = hourOf(row.startsAt);
  const end = row.endsAt === row.startsAt ? null : hourOf(row.endsAt);
  const name = row.name.trim() || "Sem nome";
  const firstName = name.split(" ")[0];

  return (
    <div
      className={cn(
        "grid grid-cols-[auto_52px_40px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card px-3.5 py-3 max-[520px]:grid-cols-[auto_46px_minmax(0,1fr)_auto]",
        attention &&
          "border-[#e5a100]/60 bg-[linear-gradient(0deg,rgb(245_199_0/0.07),rgb(245_199_0/0.07)),var(--card)]",
        clash &&
          !attention &&
          "border-[#b3261e]/40 bg-[linear-gradient(0deg,rgb(179_38_30/0.04),rgb(179_38_30/0.04)),var(--card)]",
        (isOut || fixed) && "opacity-60",
        open && "shadow-[0_0_0_4px_rgb(245_199_0/0.2)]",
      )}
    >
      {/* 44px hit area around the 20px box. */}
      <label className="-m-3 inline-flex cursor-pointer p-3">
        <Checkbox
          className="size-5 rounded-[5px]"
          // Her choice, not the server's: a row to fix stays ticked.
          checked={!isOut && !fixed && row.problem !== "conflict"}
          disabled={fixed || busy}
          aria-label={`Importar ${name} ${start}`}
          onCheckedChange={(value) => onToggle(value === true)}
        />
      </label>
      <div className="font-heading text-[15px] leading-[1.1] font-bold">
        {start}
        <small className="mt-0.5 block font-sans text-xs font-medium text-muted-foreground">
          {end ? `até ${end}` : "sem fim"}
        </small>
      </div>
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex size-10 items-center justify-center rounded-full font-heading text-sm font-extrabold max-[520px]:hidden",
          isNew
            ? "bg-brand-accent text-brand-accent-foreground"
            : "bg-primary text-white",
        )}
      >
        {name[0]?.toUpperCase()}
      </span>
      <div className="min-w-0">
        <div className="text-[15px] leading-tight font-bold break-words">
          {name}
          {row.patientId ? (
            <>
              {" "}
              <span className={cn(PILL, PILL_TONES.purple, "align-[2px]")}>
                já é sua cliente
              </span>
            </>
          ) : null}
        </div>
        <div className="text-[13px] leading-[1.35] text-muted-foreground">
          {serviceLine(row, services)}
        </div>
        {!fixed ? (
          <div className="mt-[5px] flex flex-wrap gap-1">
            {row.phone ? (
              <span className={cn(PILL, PILL_TONES.ok)}>
                <Icon name="call" size={11} stroke={2.2} />
                {formatStoredPhone(row.phone)}
              </span>
            ) : isNew ? (
              <span className={cn(PILL, PILL_TONES.neutral)}>
                <Icon name="call" size={11} stroke={2.2} />
                sem telefone
              </span>
            ) : null}
            {isNew ? (
              <span className={cn(PILL, PILL_TONES.ok)}>cliente nova</span>
            ) : null}
            {row.outsideHours ? (
              <span className={cn(PILL, PILL_TONES.warn)}>
                fora do expediente
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Icon name="quote" size={13} stroke={2} className="shrink-0" />
          <span className="min-w-0 truncate">No celular: “{row.original}”</span>
        </div>
      </div>
      {open ? (
        <button
          type="button"
          aria-label="Fechar"
          onClick={onClose}
          className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg bg-muted"
        >
          <Icon name="chevronUp" size={16} stroke={2} />
        </button>
      ) : row.problem === "conflict" ? (
        <span className={cn(PILL, PILL_TONES.clash)}>
          <Icon name="alert" size={12} stroke={2.4} />
          choque
        </span>
      ) : fixed ? (
        <span />
      ) : (
        <button
          type="button"
          aria-label={`Corrigir ${name}`}
          onClick={onOpen}
          className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
        >
          <Icon name="chevron" size={16} />
        </button>
      )}

      {open ? (
        <RowEditor
          row={row}
          services={services}
          busy={busy}
          onCancel={onClose}
          onSave={onSave}
        />
      ) : clash && !isOut ? (
        <div className="col-span-full mt-1 grid gap-3 border-t border-[#b3261e]/20 pt-3">
          <p className="text-[13px] leading-[1.45] text-[#b3261e]">
            <Icon
              name="alert"
              size={16}
              stroke={2.2}
              className="mr-[5px] inline align-[-3px]"
            />
            Choca com{" "}
            <b>
              {clash.name}
              {clash.range ? `, ${clash.range}` : ""}
            </b>
            . Você não atende as duas ao mesmo tempo.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10"
              disabled={busy}
              onClick={onOpen}
            >
              Mudar horário
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10"
              disabled={busy}
              onClick={onLeaveOut}
            >
              Deixar a {firstName} de fora
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// The fix-in-place panel: name, service, phone and time. Saving sends the
// row back ticked, so a fixed row goes in again.
function RowEditor({
  row,
  services,
  busy,
  onCancel,
  onSave,
}: {
  row: Row;
  services: ServiceOption[];
  busy: boolean;
  onCancel: () => void;
  onSave: (row: Row) => void;
}) {
  const id = useId();
  const [name, setName] = useState(row.name);
  const [serviceId, setServiceId] = useState(row.serviceId ?? "");
  const [patientId, setPatientId] = useState(row.patientId ?? "");
  const [phone, setPhone] = useState(formatStoredPhone(row.phone));
  const [start, setStart] = useState(hourOf(row.startsAt));
  const [end, setEnd] = useState(
    row.endsAt === row.startsAt ? "" : hourOf(row.endsAt),
  );
  const [error, setError] = useState("");

  function save() {
    const phoneValue = phone.trim() ? normalizeBrPhone(phone) : null;
    if (!name.trim()) return setError("Escreva o nome da cliente.");
    if (phone.trim() && !phoneValue) {
      return setError("Confira o telefone: DDD e número.");
    }
    const day = local(row.startsAt);
    const at = (hhmm: string) => {
      const [h, m] = hhmm.split(":").map(Number);
      return day.set({ hour: h, minute: m, second: 0, millisecond: 0 });
    };
    if (!/^\d{2}:\d{2}$/.test(start) || (end && !/^\d{2}:\d{2}$/.test(end))) {
      return setError("Confira o horário.");
    }
    const startsAt = at(start);
    const endsAt = end ? at(end) : startsAt;
    if (end && endsAt <= startsAt) {
      return setError("O fim precisa ser depois do início.");
    }
    setError("");
    onSave({
      ...row,
      name: name.trim(),
      serviceId: serviceId || null,
      patientId: patientId || null,
      phone: phoneValue,
      startsAt: startsAt.toUTC().toISO()!,
      endsAt: endsAt.toUTC().toISO()!,
      checked: true,
    });
  }

  return (
    <div className="col-span-full mt-1 grid gap-3 border-t border-dashed pt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-nome`}>Nome da cliente</Label>
          <Input
            id={`${id}-nome`}
            value={name}
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-servico`}>
            Serviço
            {!serviceId ? (
              <span className={cn(PILL, PILL_TONES.warn)}>falta</span>
            ) : null}
          </Label>
          <NativeSelect
            id={`${id}-servico`}
            value={serviceId}
            onChange={(event) => setServiceId(event.target.value)}
            className={!serviceId ? "border-[#e5a100]" : undefined}
          >
            <option value="">Escolha o serviço</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      {row.patientChoices.length > 1 ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-cliente`}>Qual cliente é?</Label>
          <NativeSelect
            id={`${id}-cliente`}
            value={patientId}
            onChange={(event) => setPatientId(event.target.value)}
          >
            <option value="">Escolha a cliente</option>
            {row.patientChoices.map((choice, i) => (
              <option key={choice.id} value={choice.id}>
                {choice.name} ({i + 1})
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-telefone`}>
            Telefone{" "}
            <span className="text-xs font-normal text-muted-foreground">
              (opcional)
            </span>
          </Label>
          <Input
            id={`${id}-telefone`}
            value={phone}
            inputMode="tel"
            placeholder="(11) 90000-0000"
            onChange={(event) =>
              setPhone(formatBrPhoneInput(event.target.value))
            }
          />
          <p className="text-xs text-muted-foreground">
            Sem telefone ela entra igual, só não recebe lembrete.
          </p>
        </div>
        <fieldset className="grid content-start gap-2">
          <legend className="mb-2 text-sm leading-none font-medium">
            Horário
          </legend>
          <div className="flex gap-2">
            <Input
              type="time"
              aria-label="Início"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
            <Input
              type="time"
              aria-label="Fim"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </div>
        </fieldset>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-10" disabled={busy} onClick={save}>
          Salvar
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-10"
          onClick={onCancel}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
