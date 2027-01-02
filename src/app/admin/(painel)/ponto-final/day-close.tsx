"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";

import { TurnedZ } from "@/app/landing/turned-z";
import { Avatar, clientPhotoSrc } from "@/components/avatar";
import { FormError } from "@/components/form-message";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  drawerText,
  reportText,
  type ClosingStep,
  type DayReport,
} from "@/modules/dashboard/closing";
import type { DayClosing } from "@/modules/dashboard/day-closings";
import type { DayItem } from "@/modules/dashboard/day";
import { formatCents, parsePriceToCents } from "@/modules/services/fields";

import { changeStatusAction } from "../agenda/actions";
import { markRemindedAction } from "../agenda/avisos/actions";
import { closeDayAction } from "./actions";
import { ReceiptForm, type MethodOption } from "../financeiro/receipt-forms";

const ERROR = "Não foi possível salvar. Tente novamente.";

export type ClosingItem = {
  id: string;
  patientId: string;
  patientName: string;
  patientPhotoId: string | null;
  time: string;
  service: string;
  status: DayItem["status"];
  step: ClosingStep;
  paid: { amount: string; method: string } | null;
  receive: {
    amountCents: number | null;
    methods: MethodOption[];
    today: string;
  } | null;
};

type NextDay = {
  day: string;
  items: {
    id: string;
    time: string;
    name: string;
    service: string;
    // WhatsApp link with the reminder; null without a usable phone.
    link: string | null;
    reminded: boolean;
  }[];
};

const isOpen = (item: ClosingItem) =>
  item.step !== "ahead" && item.step !== "done";

// The Zemana display type, as on the landing.
const display = "font-heading font-extrabold tracking-tight [font-stretch:78%]";
// On the yellow blocks the action is purple.
const onYellow = "bg-[#2a0081] text-white shadow-none hover:bg-[#2a0081]/90";
const at = (index: number) => ({ "--i": index }) as CSSProperties;

function Visit({
  item,
  later,
  onLater,
}: {
  item: ClosingItem;
  later: boolean;
  onLater: () => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function mark(to: "completed" | "no_show") {
    setSaving(true);
    setError(null);
    try {
      const result = await changeStatusAction({ id: item.id, to });
      if (result.ok) router.refresh();
      else setError(result.formError ?? ERROR);
    } catch {
      setError(ERROR);
    }
    setSaving(false);
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-3 py-3.5 sm:gap-x-4">
      <span className="w-13 shrink-0 font-heading text-lg font-extrabold tabular-nums">
        {item.time}
      </span>
      <Avatar
        name={item.patientName}
        seed={item.patientId}
        src={item.patientPhotoId && clientPhotoSrc(item.patientPhotoId)}
        muted={item.status === "no_show"}
        className="size-11"
      />
      <span className="grid min-w-20 flex-1 leading-snug">
        <span className="font-semibold break-words">{item.patientName}</span>
        <span className="text-sm text-muted-foreground">{item.service}</span>
      </span>
      {later || !isOpen(item) ? (
        <span className="ml-auto shrink-0 text-right text-sm leading-snug">
          {item.paid ? (
            <>
              <span className="block font-heading text-lg font-extrabold tabular-nums">
                {item.paid.amount}
              </span>
              <span className="text-muted-foreground">{item.paid.method}</span>
            </>
          ) : (
            <span className="font-semibold text-muted-foreground">
              {later
                ? "Ficou para depois"
                : item.step === "ahead"
                  ? "Ainda não terminou"
                  : item.status === "no_show"
                    ? "Faltou"
                    : "Veio"}
            </span>
          )}
        </span>
      ) : (
        <div className="flex gap-2 *:min-w-24 *:flex-1 has-[form]:w-full max-sm:w-full [&:has(form)>button]:hidden">
          {item.step === "came" ? (
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={saving}
                onClick={() => void mark("completed")}
              >
                Veio
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => void mark("no_show")}
              >
                Faltou
              </Button>
            </>
          ) : (
            <>
              {item.step === "pay" && item.receive ? (
                <ReceiptForm
                  appointmentId={item.id}
                  defaultAmountCents={item.receive.amountCents}
                  methods={item.receive.methods}
                  today={item.receive.today}
                />
              ) : (
                <Button asChild variant="secondary">
                  <Link href={`/admin/agenda/${item.id}` as Route}>
                    {item.step === "pay" ? "Receber" : "Responder"}
                  </Link>
                </Button>
              )}
              <Button type="button" variant="outline" onClick={onLater}>
                Depois
              </Button>
            </>
          )}
        </div>
      )}
      <FormError message={error} />
    </li>
  );
}

function Tomorrow({
  next,
  warned,
  onWarn,
}: {
  next: NextDay;
  warned: Set<string>;
  onWarn: (id: string) => void;
}) {
  return (
    <section
      aria-labelledby="amanha"
      style={at(2)}
      className="corte-rise relative isolate overflow-hidden rounded-3xl bg-[#f5c700] p-6 text-[#2a0081]"
    >
      <TurnedZ className="-right-20 -bottom-20 w-72 text-[#ffd84d]" />
      <h2 id="amanha" className={cn(display, "text-4xl leading-none")}>
        {next.day}
      </h2>
      {next.items.length === 0 ? (
        <p className="mt-3 font-medium">Nada confirmado ainda.</p>
      ) : (
        <ul className="mt-4 grid gap-5">
          {next.items.map((item) => (
            <li key={item.id} className="grid gap-3">
              <div className="flex items-center gap-4">
                <span
                  className={cn(display, "text-5xl leading-none tabular-nums")}
                >
                  {item.time}
                </span>
                <span className="grid min-w-0 leading-snug">
                  <span className="font-bold break-words">{item.name}</span>
                  <span className="text-sm font-medium">{item.service}</span>
                </span>
              </div>
              {item.link && !warned.has(item.id) ? (
                <Button asChild className={onYellow}>
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Avisar ${item.name} pelo WhatsApp`}
                    onClick={() => onWarn(item.id)}
                  >
                    <Icon name="chat" />
                    Avisar no WhatsApp
                  </a>
                </Button>
              ) : (
                <p className="text-sm font-bold">
                  {item.link ? "Aviso enviado" : "Sem WhatsApp cadastrado"}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Line({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-bold tabular-nums">{value}</dd>
    </div>
  );
}

export function DayClose({
  day,
  closing,
  items,
  clinicName,
  dayText,
  received,
  cashCents,
  returning,
  next,
}: {
  // yyyy-mm-dd
  day: string;
  // On record when this day was already closed.
  closing: DayClosing | null;
  items: ClosingItem[];
  clinicName: string;
  dayText: string;
  received: DayReport["received"];
  // What the drawer should hold.
  cashCents: number;
  // The clients of today who already have another appointment.
  returning: string[];
  next: NextDay | null;
}) {
  const [later, setLater] = useState<string[]>([]);
  const [counted, setCounted] = useState(() =>
    closing?.countedCents == null
      ? ""
      : (closing.countedCents / 100).toFixed(2).replace(".", ","),
  );
  const [closed, setClosed] = useState(closing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warned, setWarned] = useState(
    () => new Set(next?.items.filter((i) => i.reminded).map((i) => i.id)),
  );
  // Keyed by the step too: "later" on a payment never hides another question.
  const key = (item: ClosingItem) => `${item.id}-${item.step}`;
  const open = items.filter((i) => isOpen(i) && !later.includes(key(i))).length;
  const ahead = items.filter((i) => i.step === "ahead").length;
  const came = items.filter((i) => i.status === "completed");
  const missed = items.filter((i) => i.status === "no_show").length;
  const leaving = came.filter(
    (item, index) =>
      !returning.includes(item.patientId) &&
      came.findIndex((i) => i.patientId === item.patientId) === index,
  );
  const countedCents = parsePriceToCents(counted);
  // A closed day keeps the result of when it was closed.
  const drawerCents = closed
    ? closed.drawerCents
    : countedCents === null
      ? null
      : countedCents - cashCents;
  const report: DayReport = {
    dayText,
    came: came.length,
    missed,
    received,
    drawerCents,
  };

  async function close() {
    setSaving(true);
    setError(null);
    const result = await closeDayAction({
      day,
      countedCents: cashCents > 0 ? countedCents : null,
    }).catch(() => null);
    setSaving(false);
    if (!result?.ok) {
      setError(
        result?.formError ?? "Não foi possível fechar o dia. Tente de novo.",
      );
      return;
    }
    setClosed(result.closing);
    scrollTo(0, 0);
  }

  function warn(id: string) {
    setWarned((ids) => new Set(ids).add(id));
    void markRemindedAction(id)
      .catch(() => ({ ok: false }))
      .then(({ ok }) => {
        if (ok) return;
        setWarned((ids) => new Set([...ids].filter((other) => other !== id)));
      });
  }

  const first = next?.items[0];
  if (closed) {
    return (
      <section
        aria-labelledby="fim"
        className="relative isolate mb-24 grid max-w-5xl grid-cols-[minmax(0,1fr)] items-center gap-10 overflow-hidden rounded-3xl bg-[#f5c700] p-6 text-[#2a0081] sm:p-10 md:mb-0 lg:min-h-[36rem] lg:grid-cols-[minmax(0,1fr)_340px] dark:bg-[#2a0081] dark:text-white"
      >
        <TurnedZ className="-right-24 -bottom-24 w-[26rem] text-[#ffd84d] lg:-right-10 lg:-bottom-16 lg:w-[42rem] dark:text-[#3b0fa3]" />
        <div className="corte-rise">
          <p className="font-semibold">{dayText}</p>
          <h1
            id="fim"
            className={cn(
              display,
              "mt-3 text-[clamp(3rem,15vw,5.9rem)] leading-[0.86] dark:text-[#f5c700]",
            )}
          >
            Dia encerrado.
          </h1>
          <p className="mt-6 max-w-sm text-xl leading-snug font-medium">
            {next && first
              ? `${next.day} começa às ${first.time}, com ${first.name}.`
              : "Nada marcado nos próximos dias."}
          </p>
          <div className="mt-7 flex flex-wrap gap-3 *:max-sm:w-full">
            <Button
              asChild
              size="lg"
              className={cn(
                onYellow,
                "dark:bg-highlight dark:text-highlight-foreground",
              )}
            >
              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(reportText(clinicName, report))}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="chat" />
                Enviar resumo no WhatsApp
              </a>
            </Button>
            <Button
              asChild
              size="lg"
              variant="ghost"
              className="border-2 border-current hover:bg-white/30 hover:text-current"
            >
              <Link href="/admin">Voltar ao início</Link>
            </Button>
          </div>
          <button
            type="button"
            onClick={() => setClosed(null)}
            className="mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            Reabrir o dia
          </button>
        </div>
        <div
          style={at(3)}
          className="corte-rise rounded-3xl bg-card p-6 text-card-foreground"
        >
          <h2 className={cn(display, "text-3xl leading-none")}>{clinicName}</h2>
          {received ? (
            <div className="mt-5">
              <p className="text-sm text-muted-foreground">Entrou hoje</p>
              <p
                className={cn(
                  display,
                  "text-5xl leading-none text-primary-text tabular-nums",
                )}
              >
                {formatCents(received.cents)}
              </p>
            </div>
          ) : null}
          <dl className="mt-4 divide-y">
            {received?.methods.map(({ name, cents }) => (
              <Line key={name} label={name} value={formatCents(cents)} />
            ))}
            <Line label="Atendimentos" value={came.length} />
            <Line label="Faltas" value={missed} />
            {drawerCents === null ? null : (
              <Line label="Gaveta" value={drawerText(drawerCents)} />
            )}
          </dl>
        </div>
      </section>
    );
  }

  const facts: [string, string | number][] = [
    ...(received?.methods.map(({ name, cents }): [string, string] => [
      name,
      formatCents(cents),
    ]) ?? []),
    [came.length === 1 ? "Veio" : "Vieram", came.length],
    [missed === 1 ? "Faltou" : "Faltaram", missed],
  ];
  return (
    <div className="grid max-w-5xl gap-5 pb-24 md:pb-0">
      <section
        aria-labelledby="ponto-final"
        className="corte-rise relative isolate grid items-center gap-8 overflow-hidden rounded-3xl bg-[#2a0081] p-6 text-white md:p-8 lg:grid-cols-[1fr_320px]"
      >
        <TurnedZ className="-right-24 -bottom-16 w-96 text-[#3b0fa3] lg:-top-28 lg:right-20 lg:bottom-auto lg:w-[38rem]" />
        <div>
          <p className="font-semibold text-white/75">{dayText}</p>
          <h1
            id="ponto-final"
            className={cn(
              display,
              "text-[min(8.8vw,2.25rem)] leading-none xl:text-5xl",
            )}
          >
            Ponto final do{" "}
            <span className="whitespace-nowrap">
              dia
              <span aria-hidden="true" className="corte-dot">
                .
              </span>
            </span>
          </h1>
          <p className="mt-7 font-semibold text-white/75">
            {received ? "Entrou hoje" : "Atendimentos de hoje"}
          </p>
          <p
            className={cn(
              display,
              "text-[clamp(2.75rem,13.5vw,5.5rem)] leading-[0.95] whitespace-nowrap text-highlight tabular-nums",
            )}
          >
            {received ? formatCents(received.cents) : came.length}
          </p>
          <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-white/75">{label}</dt>
                <dd className="font-heading text-lg font-bold tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {cashCents > 0 ? (
          <div className="grid gap-3 rounded-3xl bg-card p-5 text-card-foreground md:p-6">
            <h2 className={cn(display, "text-3xl leading-none")}>
              A gaveta bateu?
            </h2>
            <div className="grid gap-1.5">
              <Label htmlFor="gaveta">Dinheiro contado, sem o troco</Label>
              <Input
                id="gaveta"
                inputMode="decimal"
                autoComplete="off"
                value={counted}
                aria-describedby="gaveta-resultado"
                onChange={(event) => setCounted(event.target.value)}
              />
            </div>
            <p id="gaveta-resultado" aria-live="polite" className="min-h-8">
              {drawerCents === null ? (
                <span className="text-sm text-muted-foreground">
                  Deve ter {formatCents(cashCents)} em dinheiro.
                </span>
              ) : (
                <span
                  className={cn(
                    display,
                    "text-3xl leading-none",
                    drawerCents === 0
                      ? "text-primary-text"
                      : "text-destructive",
                  )}
                >
                  {drawerText(drawerCents)}
                </span>
              )}
            </p>
          </div>
        ) : null}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px]">
        <section
          aria-labelledby="atendimentos"
          style={at(1)}
          className="corte-rise rounded-3xl border bg-card p-5 md:p-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
            <h2
              id="atendimentos"
              className={cn(display, "text-4xl leading-none")}
            >
              Quem veio hoje?
            </h2>
            {items.length > 0 ? (
              <p className="text-sm font-semibold text-muted-foreground">
                {open === 0 ? "Tudo resolvido" : `${open} para resolver`}
              </p>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="py-4 text-muted-foreground">
              Nenhum atendimento hoje.
            </p>
          ) : (
            <ul aria-labelledby="atendimentos" className="mt-2 divide-y">
              {items.map((item) => (
                <Visit
                  key={key(item)}
                  item={item}
                  later={later.includes(key(item))}
                  onLater={() => setLater((ids) => [...ids, key(item)])}
                />
              ))}
            </ul>
          )}
          <Button
            type="button"
            variant={open > 0 || ahead > 0 ? "outline" : "default"}
            className={cn(display, "mt-3 h-15 w-full text-2xl")}
            disabled={open > 0 || ahead > 0 || saving}
            onClick={() => void close()}
          >
            {open > 0
              ? `Falta resolver ${open}`
              : ahead > 0
                ? "O dia ainda não acabou"
                : saving
                  ? "Salvando..."
                  : "Dar o ponto final"}
          </Button>
          <FormError message={error} />
        </section>

        <div className="grid gap-5">
          {next ? <Tomorrow next={next} warned={warned} onWarn={warn} /> : null}
          {leaving.length > 0 ? (
            <section
              aria-labelledby="sem-volta"
              style={at(3)}
              className="corte-rise rounded-3xl bg-secondary p-6 text-secondary-foreground"
            >
              <h2
                id="sem-volta"
                className={cn(display, "text-3xl leading-none text-balance")}
              >
                Saiu sem marcar a volta
              </h2>
              <ul className="mt-3 divide-y divide-current/15">
                {leaving.map((item) => (
                  <li
                    key={item.patientId}
                    className="flex min-h-12 items-center justify-between gap-3"
                  >
                    <span className="min-w-0 font-semibold break-words">
                      {item.patientName}
                    </span>
                    <Link
                      href={
                        `/admin/agenda/novo?paciente=${item.patientId}` as Route
                      }
                      aria-label={`Marcar a volta de ${item.patientName}`}
                      className="inline-flex min-h-11 shrink-0 items-center font-bold underline underline-offset-4"
                    >
                      Marcar
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
