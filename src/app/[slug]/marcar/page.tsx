import { DateTime } from "luxon";
import type { Metadata } from "next";

import {
  listBookableServices,
  listPackageCredits,
} from "@/modules/booking/booking";
import { requireClient, requireClinic } from "@/modules/clients/session";
import { whatsappRemindersAvailable } from "@/modules/reminders/whatsapp";

import { ResendVerification } from "../resend-verification";
import { ClinicContacts, PageTitle, priceLabel, Unavailable } from "../ui";

import { BookingFlow, type ServiceOption } from "./booking-flow";

export const metadata: Metadata = { title: "Marcar horário" };

export default async function BookPage({
  params,
  searchParams,
}: PageProps<"/[slug]/marcar">) {
  const { slug } = await params;
  const { servico } = await searchParams;
  // Keep a chosen service through sign-in (safeNext only accepts a uuid).
  const wanted =
    typeof servico === "string" && /^[0-9a-f-]{36}$/i.test(servico)
      ? servico
      : undefined;
  const back = wanted ? `/${slug}/marcar?servico=${wanted}` : `/${slug}/marcar`;
  // Online booking off: the contact message, signed in or not (a visitor
  // is not sent to sign in for a page she could not use).
  const publicClinic = await requireClinic(slug);
  if (!publicClinic.onlineBookingEnabled) {
    return <Unavailable clinic={publicClinic} />;
  }
  const { ctx, clinic, user } = await requireClient(slug, back);
  if (!clinic.onlineBookingEnabled) return <Unavailable clinic={clinic} />;

  // She may sign in before confirming; booking waits for the confirmation.
  if (!user.emailVerified) {
    return (
      <>
        <PageTitle
          description={`Enviamos um link para ${user.email}. Abra o link do e-mail para poder marcar horários.`}
        >
          Confirme seu e-mail
        </PageTitle>
        <ResendVerification slug={clinic.slug} email={user.email} />
      </>
    );
  }

  const [bookable, credits] = await Promise.all([
    listBookableServices(ctx),
    listPackageCredits(ctx),
  ]);
  // Services of her paid package come first, marked as package sessions.
  const left = (id: string) => credits.get(id) ?? 0;
  const services: ServiceOption[] = bookable
    .toSorted((a, b) => Number(left(b.id) > 0) - Number(left(a.id) > 0))
    .map((service) => ({
      id: service.id,
      name: service.name,
      description: service.description,
      durationMinutes: service.durationMinutes,
      price:
        left(service.id) > 0
          ? `Do seu pacote · ${left(service.id)} ${left(service.id) === 1 ? "sessão paga" : "sessões pagas"}`
          : priceLabel(service.priceDisplay, service.priceCents),
    }));
  if (services.length === 0) {
    return (
      <>
        <PageTitle description="No momento não há serviços para marcar pela internet.">
          Marcar horário
        </PageTitle>
        <ClinicContacts clinic={clinic} />
      </>
    );
  }

  const today = DateTime.now().setZone(clinic.timezone).startOf("day");
  // data-wide: the layout gives the flow the wide column from lg.
  return (
    <div data-wide="" className="grid gap-6 lg:gap-8">
      <PageTitle>Marcar horário</PageTitle>
      <BookingFlow
        slug={clinic.slug}
        services={services}
        initialServiceId={wanted}
        today={today.toFormat("yyyy-MM-dd")}
        lastDay={today
          .plus({ days: clinic.maxAdvanceDays })
          .toFormat("yyyy-MM-dd")}
        reminderAvailable={
          whatsappRemindersAvailable() && clinic.whatsappRemindersEnabled
        }
      />
    </div>
  );
}
