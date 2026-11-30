import type { Metadata } from "next";
import Link from "next/link";

import { SITE_URL } from "@/app/site-url";
import { PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/modules/auth/session";
import { formatStoredPhone } from "@/modules/patients/fields";
import {
  LAPSE_DAYS,
  listLapsedPatients,
  type LapseDays,
} from "@/modules/patients/patients";
import { whatsappLink } from "@/modules/reminders/message";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

export const metadata: Metadata = { title: "Clientes sumidas" };

const DEFAULT_DAYS: LapseDays = 60;

const actionClass =
  "inline-flex min-h-11 items-center rounded-full bg-muted px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const dateLabel = new Intl.DateTimeFormat("pt-BR", {
  timeZone: CLINIC_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

function parseDays(value: string | string[] | undefined): LapseDays {
  const days = Number(value);
  return LAPSE_DAYS.find((option) => option === days) ?? DEFAULT_DAYS;
}

// Whole days between the last visit and now.
const daysSince = (date: Date, now: Date) =>
  Math.floor((now.getTime() - date.getTime()) / 86_400_000);

export default async function LapsedPatientsPage({
  searchParams,
}: {
  searchParams: Promise<{ dias?: string | string[] }>;
}) {
  const { clinicId, clinic } = await requireAdmin();
  const days = parseDays((await searchParams).dias);
  const now = new Date();
  const items = await listLapsedPatients(clinicId, days, now);
  const bookingUrl = `${SITE_URL}/${clinic.slug}/marcar`;

  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader
        title="Clientes sumidas"
        eyebrow={`Sem vir há ${days} dias ou mais e sem horário marcado`}
      />

      <nav aria-label="Tempo sem vir" className="flex flex-wrap gap-2">
        {LAPSE_DAYS.map((option) => (
          <Link
            key={option}
            href={`/admin/pacientes/sumidas?dias=${option}`}
            aria-current={option === days ? "page" : undefined}
            className={`${actionClass} aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground`}
          >
            {option} dias
          </Link>
        ))}
      </nav>

      {items.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {items.map((item) => {
            const firstName = (item.nickname ?? item.name).split(" ")[0];
            const message = `Oi, ${firstName}! Tudo bem? Faz um tempinho que você não vem aqui na ${clinic.name}, estamos com saudade. Quer marcar um horário? É só escolher por aqui: ${bookingUrl}`;
            const link = item.phone ? whatsappLink(item.phone, message) : null;
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="grid min-w-0 gap-0.5">
                  <Link
                    href={`/admin/pacientes/${item.id}`}
                    className="font-semibold break-words underline-offset-4 hover:underline"
                  >
                    {item.name}
                    {item.nickname ? ` (${item.nickname})` : ""}
                  </Link>
                  <span className="text-sm text-muted-foreground">
                    Última vez: {dateLabel.format(item.lastVisitAt)} (
                    {daysSince(item.lastVisitAt, now)} dias) ·{" "}
                    {item.lastServiceName}
                    {item.phone ? ` · ${formatStoredPhone(item.phone)}` : ""}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {link ? (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Chamar ${item.name} no WhatsApp`}
                      className={actionClass}
                    >
                      WhatsApp
                    </a>
                  ) : null}
                  <Link
                    href={`/admin/agenda/novo?paciente=${item.id}`}
                    aria-label={`Agendar ${item.name}`}
                    className={actionClass}
                  >
                    Agendar
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          Ninguém sumido há {days} dias ou mais. Ótimo sinal!
        </p>
      )}

      <Link
        href="/admin/pacientes"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline dark:text-foreground"
      >
        Voltar aos clientes
      </Link>
    </div>
  );
}
