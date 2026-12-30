import "server-only";

import { getAppointment } from "@/modules/appointments/appointments";
import { serviceLabel } from "@/modules/appointments/fields";
import {
  previewCancellation,
  sweepBeforePanel,
} from "@/modules/asaas/deposits";
import { depositMinutesLeft, type DepositStatus } from "@/modules/asaas/rules";
import { moduleActive, type PanelContext } from "@/modules/auth/session";
import {
  getAppointmentBilling,
  RECEIVABLE_STATUSES,
} from "@/modules/finance/receipts";
import {
  findSessionInstallment,
  listPaymentMethods,
} from "@/modules/finance/sales";
import { listActiveProfessionals } from "@/modules/professionals/professionals";

import { money } from "../financeiro/ui";

// The Pix deposit of an online booking, in the header. An expired or closed
// one took no money: nothing to say.
const DEPOSIT_TEXTS: Partial<
  Record<DepositStatus, (amount: string) => string>
> = {
  pending: (amount) => `Sinal de ${amount} aguardando o Pix da cliente.`,
  paid: (amount) => `Sinal pago ${amount}.`,
  kept: (amount) => `Sinal de ${amount} ficou com a clínica.`,
  refunded: (amount) => `Sinal de ${amount} devolvido à cliente.`,
};

// One appointment with its payment and deposit rules worked out, shared by
// its page and by the agenda's side panel. Null when it is not this clinic's.
export async function loadAppointmentView(
  session: PanelContext,
  id: string,
  now: Date,
) {
  const { clinicId } = session;
  // An expired Pix hold is cancelled before the screen shows it.
  await sweepBeforePanel(clinicId);
  const appointment = await getAppointment(clinicId, id, now);
  if (!appointment) return null;
  const { deposit } = appointment;
  // Held for a Pix deposit: "Aguardando sinal · N min" instead of "Solicitado".
  const holdMinutes =
    appointment.status === "requested" && deposit?.status === "pending"
      ? depositMinutesLeft(deposit.expiresAt, now)
      : undefined;
  // A package session paid per session: its open installment, to receive now.
  // Otherwise a single appointment is received on the spot ("Receber").
  // With the finance module off there is no payment block at all.
  const [[sessionInstallment, methods, billing], professionals] =
    await Promise.all([
      moduleActive(session, "finance")
        ? Promise.all([
            findSessionInstallment(clinicId, appointment.id),
            listPaymentMethods(clinicId),
            getAppointmentBilling(clinicId, appointment.id),
          ])
        : ([null, [], null] as const),
      listActiveProfessionals(clinicId),
    ]);
  // An online booking with a deposit sale is paid through that sale, never
  // with a separate receipt.
  const hasDepositSale =
    deposit?.status === "paid" || deposit?.status === "kept";
  const receivable =
    !sessionInstallment &&
    !hasDepositSale &&
    billing !== null &&
    !billing.inPackage &&
    (RECEIVABLE_STATUSES as readonly string[]).includes(appointment.status);
  // A paid deposit with the rest still open shows in "Pagamento da sessão",
  // right above "Receber agora"; otherwise in the header.
  const depositWithRest =
    deposit?.status === "paid" && sessionInstallment ? deposit : null;
  const depositText =
    deposit && !depositWithRest
      ? (DEPOSIT_TEXTS[deposit.status]?.(money(deposit.amountCents)) ?? null)
      : null;
  const sessionText = sessionInstallment
    ? depositWithRest
      ? `Sinal pago ${money(depositWithRest.amountCents)} · Falta ${money(sessionInstallment.outstandingCents)}.`
      : `Falta receber ${money(sessionInstallment.outstandingCents)}.`
    : null;
  // A paid deposit: cancelling asks who called it off and says what happens
  // to the deposit (the clinic always refunds; the patient only more than
  // 24h before).
  const cancelPreview =
    deposit?.status === "paid" &&
    appointment.allowedTransitions.includes("cancelled")
      ? await previewCancellation(clinicId, appointment.id, "patient", now)
      : null;
  const depositCancel = cancelPreview?.hasPaidDeposit
    ? {
        amount: money(cancelPreview.amountCents),
        patientRefunds: cancelPreview.outcome === "refund",
      }
    : undefined;

  return {
    appointment,
    holdMinutes,
    sessionInstallment,
    sessionText,
    methods: [...methods],
    billing,
    receivable,
    depositText,
    depositCancel,
    professionals,
    // With a team of one, nothing about professionals is shown.
    showProfessional:
      professionals.length > 1 ||
      !professionals.some((p) => p.id === appointment.professionalId),
    serviceText: serviceLabel(
      appointment.customLabel
        ? `${appointment.customLabel} (${appointment.serviceName})`
        : appointment.serviceName,
      appointment.extras.map((extra) => extra.name),
    ),
  };
}
