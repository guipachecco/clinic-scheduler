import type { Route } from "next";
import Link from "next/link";

import { Avatar, clientPhotoSrc } from "@/components/avatar";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ageOn,
  formatStoredPhone,
  isMinor,
  todayInClinic,
} from "@/modules/patients/fields";
import type { PatientRecord } from "@/modules/patients/patients";
import { whatsappNumber } from "@/modules/reminders/message";

import { money } from "../../financeiro/ui";
import { formatDate, visitAgo } from "../format";

// Up to here the loyalty card is drawn as stamps; a longer one is only text.
const MAX_STAMPS = 12;

function Fact({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

function LoyaltyCard({ stamps, visits }: { stamps: number; visits: number }) {
  return (
    <div className="grid gap-3 border-t py-4">
      <p className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
        Cartão fidelidade
        <span className="font-semibold text-foreground tabular-nums">
          {stamps} de {visits}
        </span>
      </p>
      {visits <= MAX_STAMPS ? (
        <div
          aria-hidden="true"
          className="grid grid-cols-10 gap-1.5 lg:grid-cols-5 lg:gap-2"
        >
          {Array.from({ length: visits }, (_, index) => (
            <span
              key={index}
              className={cn(
                "grid aspect-square max-h-10 w-full max-w-10 place-content-center justify-self-center rounded-full [&_svg]:size-4 [&_svg]:stroke-[3]",
                index < stamps
                  ? "bg-highlight text-highlight-foreground"
                  : "border-2 border-dashed border-input",
              )}
            >
              {index < stamps ? <Icon name="check" /> : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// Who she is and what to do with her. Money and loyalty come as null while
// their modules are off.
export function ProfileCard({
  patient,
  lastVisit,
  owedCents,
  loyalty,
}: {
  patient: PatientRecord;
  lastVisit: Date | null;
  owedCents: number | null;
  loyalty: { stamps: number; visits: number } | null;
}) {
  const today = todayInClinic();
  const whatsapp = patient.phone ? whatsappNumber(patient.phone) : null;
  const editHref = `/admin/pacientes/${patient.id}/editar` as Route;
  return (
    <section
      aria-labelledby="nome"
      className="overflow-hidden rounded-3xl border bg-card"
    >
      <div
        aria-hidden="true"
        className="relative h-16 overflow-hidden bg-secondary lg:h-24"
      >
        <span className="absolute top-5 -left-4 h-4 w-[120%] -rotate-6 bg-highlight lg:top-9" />
      </div>
      <div className="relative -mt-12 grid justify-items-center gap-1 px-5 text-center">
        <Avatar
          name={patient.name}
          seed={patient.id}
          src={patient.photoId ? clientPhotoSrc(patient.photoId) : null}
          className="size-24 text-3xl ring-4 ring-card"
        />
        <h1
          id="nome"
          className="mt-2 font-heading text-2xl leading-tight font-extrabold tracking-tight break-words"
        >
          {patient.name}
        </h1>
        {patient.nickname ? (
          <p className="text-sm text-muted-foreground">
            Apelido: {patient.nickname}
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground tabular-nums">
          {patient.phone ? formatStoredPhone(patient.phone) : "Sem telefone"}
        </p>
        {patient.birthDate ? (
          <p className="text-sm text-muted-foreground">
            {ageOn(patient.birthDate, today)} anos (
            {formatDate(patient.birthDate)})
          </p>
        ) : (
          <Link
            href={editHref}
            className="text-sm font-semibold text-primary-text underline underline-offset-4"
          >
            Falta a data de nascimento
          </Link>
        )}
        {patient.birthDate && isMinor(patient.birthDate, today) ? (
          <span className="rounded-full bg-highlight px-2.5 py-0.5 text-xs font-semibold text-highlight-foreground">
            Menor de idade
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2 p-5">
        {/* An opaque id, as in this record's own URL. */}
        <Button asChild className="col-span-2">
          <Link href={`/admin/agenda/novo?paciente=${patient.id}` as Route}>
            <Icon name="calendar" />
            Agendar
          </Link>
        </Button>
        {whatsapp ? (
          <Button asChild variant="outline" className="px-2">
            <a
              href={`https://wa.me/${whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="chat" />
              WhatsApp
            </a>
          </Button>
        ) : null}
        <Button
          asChild
          variant="outline"
          className={cn("px-2", !whatsapp && "col-span-2")}
        >
          <Link href={editHref}>
            <Icon name="pencil" />
            <span>
              Editar<span className="sr-only"> cadastro</span>
            </span>
          </Link>
        </Button>
      </div>

      <div className="px-5 pb-1">
        <dl className="divide-y border-t">
          <Fact label="Última visita">
            {lastVisit ? visitAgo(lastVisit) : "Ainda não veio"}
          </Fact>
          {owedCents === null ? null : (
            <Fact label="Falta pagar">
              {owedCents > 0 ? money(owedCents) : "Nada"}
            </Fact>
          )}
        </dl>
        {loyalty ? <LoyaltyCard {...loyalty} /> : null}
      </div>
    </section>
  );
}
