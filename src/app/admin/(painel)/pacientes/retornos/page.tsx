import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DateTime } from "luxon";

import { SITE_URL } from "@/app/site-url";
import { PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/modules/auth/session";
import { hasModule } from "@/modules/clinics/modules";
import { formatStoredPhone } from "@/modules/patients/fields";
import {
  listDueReturns,
  recoveredThisMonth,
  RETURN_AHEAD_DAYS,
} from "@/modules/patients/returns";
import { returnText, whatsappLink } from "@/modules/reminders/message";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";
import { formatCents } from "@/modules/services/fields";

import { ContactButton } from "./contact-button";

export const metadata: Metadata = { title: "Retornos" };

const actionClass =
  "inline-flex min-h-11 items-center rounded-full bg-muted px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const shortDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: CLINIC_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
});

// yyyy-mm-dd -> dd/mm
const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function dueLabel(dueOn: string, today: string) {
  if (dueOn < today) return `Retorno venceu em ${dayMonth(dueOn)}`;
  if (dueOn === today) return "Retorno é hoje";
  return `Retorno em ${dayMonth(dueOn)}`;
}

export default async function ReturnsPage() {
  const { clinicId, clinic, isRoot } = await requireAdmin();
  if (!hasModule(clinic, "clinical")) notFound();
  const now = new Date();
  const [items, recovered] = await Promise.all([
    listDueReturns(clinicId, now),
    recoveredThisMonth(clinicId, now),
  ]);
  const local = DateTime.fromJSDate(now, { zone: CLINIC_TIME_ZONE });
  const today = local.toISODate()!;
  const month = local.setLocale("pt-BR").toFormat("LLLL");
  const bookingUrl = `${SITE_URL}/${clinic.slug}/marcar`;

  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader
        title="Retornos"
        eyebrow={`Retorno vencido ou nos próximos ${RETURN_AHEAD_DAYS} dias, sem horário marcado`}
      />

      <section
        aria-labelledby="recuperado"
        className="grid gap-1 rounded-2xl border bg-card px-4 py-4"
      >
        <h2 id="recuperado" className="text-sm text-muted-foreground">
          Valor recuperado em {month} (estimado)
        </h2>
        <p className="text-2xl font-bold">
          {formatCents(recovered.cents)}
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {recovered.count === 1
              ? "1 atendimento"
              : `${recovered.count} atendimentos`}
          </span>
        </p>
        <p className="text-sm text-muted-foreground">
          Soma o que foi realizado por quem você chamou até 30 dias antes de
          marcar. Sessão de pacote conta zero.
        </p>
      </section>

      {items.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {items.map((item) => {
            const link = item.phone
              ? whatsappLink(
                  item.phone,
                  returnText({
                    patientName: item.name,
                    nickname: item.nickname,
                    clinicName: clinic.name,
                    bookingUrl,
                  }),
                )
              : null;
            return (
              <li
                key={item.patientId}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="grid min-w-0 gap-0.5">
                  <Link
                    href={`/admin/pacientes/${item.patientId}`}
                    className="font-semibold break-words underline-offset-4 hover:underline"
                  >
                    {item.name}
                    {item.nickname ? ` (${item.nickname})` : ""}
                  </Link>
                  <span className="text-sm text-muted-foreground">
                    {dueLabel(item.dueOn, today)} · {item.serviceName}
                    {item.phone ? ` · ${formatStoredPhone(item.phone)}` : ""}
                  </span>
                  {item.lastContactAt ? (
                    <span className="text-sm font-medium text-primary-text">
                      Contatada em {shortDate.format(item.lastContactAt)}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {link && !isRoot ? (
                    <ContactButton
                      href={link}
                      patientId={item.patientId}
                      label={`Chamar ${item.name} no WhatsApp`}
                      className={actionClass}
                    />
                  ) : null}
                  <Link
                    href={`/admin/agenda/novo?paciente=${item.patientId}`}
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
          Nenhum retorno para chamar agora.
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
