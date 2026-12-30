"use server";

import { DateTime } from "luxon";
import * as z from "zod";

import { getPatientAlerts } from "@/modules/anamnesis/anamnesis";
import { availableTemplates } from "@/modules/anamnesis/template";
import { requireAdmin } from "@/modules/auth/session";
import { getPatient } from "@/modules/patients/patients";
import { reminderLinkFor } from "@/modules/reminders/manual";
import {
  CLINIC_TIME_ZONE,
  formatLocal,
  todayLocal,
} from "@/modules/schedule/time";

import { formatDay, money } from "../financeiro/ui";
import { formatDate } from "../pacientes/format";
import { loadAppointmentView } from "./appointment-view";

const NOT_FOUND = "Atendimento não encontrado.";
const LOAD_ERROR = "Não foi possível abrir o atendimento. Tente novamente.";

// What the agenda's side panel shows of one appointment. The full page keeps
// the rest: products, notes, extras and the package's payment.
async function panelData(id: string) {
  const session = await requireAdmin();
  const { clinicId } = session;
  const now = new Date();
  const view = await loadAppointmentView(session, id, now);
  if (!view) return null;
  const { appointment, billing } = view;
  const patient = appointment.patientAnonymized
    ? null
    : await getPatient(clinicId, appointment.patientId);
  const digits = patient?.phone?.replace(/\D/g, "") ?? "";
  // Only a confirmed appointment still ahead gets the reminder text.
  const remind =
    appointment.status === "confirmed" && appointment.startsAt > now;
  const [reminder, alerts] = await Promise.all([
    remind && digits
      ? reminderLinkFor(
          clinicId,
          {
            patientName: appointment.patientName,
            patientPhone: patient?.phone ?? null,
            serviceName: appointment.serviceName,
            startsAt: appointment.startsAt,
          },
          now,
        )
      : null,
    availableTemplates(session.clinic).length > 0
      ? getPatientAlerts(clinicId, appointment.patientId, {
          userId: session.user.id,
          isRoot: session.isRoot,
        })
      : [],
  ]);

  return {
    id: appointment.id,
    patientId: appointment.patientId,
    patientName: appointment.patientName,
    patientPhotoId: appointment.patientPhotoId,
    alerts: alerts.map(
      (alert) => `${alert.text} (${formatDate(alert.takenOn)})`,
    ),
    status: appointment.status,
    holdMinutes: view.holdMinutes,
    startsAt: appointment.startsAt.toISOString(),
    date: DateTime.fromJSDate(appointment.startsAt, {
      zone: CLINIC_TIME_ZONE,
    }).toFormat("yyyy-MM-dd"),
    startTime: formatLocal(appointment.startsAt, "HH:mm"),
    endTime: formatLocal(appointment.endsAt, "HH:mm"),
    durationMinutes: appointment.durationMinutes,
    serviceText: view.serviceText,
    professionalName: view.showProfessional
      ? appointment.professionalName
      : null,
    online: appointment.source === "online",
    patientReply: appointment.patientReply,
    depositText: view.depositText,
    depositCancel: view.depositCancel,
    editable: appointment.editable,
    allowedTransitions: appointment.allowedTransitions,
    whatsapp: digits
      ? {
          href: reminder ?? `https://api.whatsapp.com/send?phone=${digits}`,
          mark: reminder !== null,
        }
      : null,
    // One of the two at most: the text of what was or is to be paid, or the
    // form to receive it now.
    paymentText: billing?.receipt
      ? `Recebido: ${money(billing.receipt.amountCents)} no ${billing.receipt.methodName} em ${formatDay(billing.receipt.receivedOn)}.`
      : view.sessionText,
    receive:
      view.receivable && !billing?.receipt
        ? {
            amountCents: billing?.servicePriceCents ?? null,
            methods: view.methods.map(({ id, name }) => ({ id, name })),
            today: todayLocal(),
          }
        : null,
  };
}

export type AppointmentPanelData = NonNullable<
  Awaited<ReturnType<typeof panelData>>
>;

export async function loadAppointmentPanelAction(
  id: string,
): Promise<
  { ok: true; data: AppointmentPanelData } | { ok: false; formError: string }
> {
  // Outside the try: it redirects when the session is gone.
  await requireAdmin();
  if (!z.uuid().safeParse(id).success) {
    return { ok: false, formError: NOT_FOUND };
  }
  try {
    const data = await panelData(id);
    return data ? { ok: true, data } : { ok: false, formError: NOT_FOUND };
  } catch {
    return { ok: false, formError: LOAD_ERROR };
  }
}
