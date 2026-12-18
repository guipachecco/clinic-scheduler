import "server-only";

import { and, asc, desc, eq, gt, gte, inArray, lt, ne, sql } from "drizzle-orm";

import { inClinic, type Tx } from "@/db/client";
import { isAppointmentOverlapError, isUniqueViolation } from "@/db/errors";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  appointments,
  appointmentServices,
  asaasDeposits,
  auditLogs,
  patients,
  professionals,
  saleSessions,
  serviceCategories,
  services,
  userPhotos,
} from "@/db/schema";
import { asaasEnabled } from "@/modules/asaas/accounts";
import type { Fetch } from "@/modules/asaas/api";
import {
  cancelChargeQuietly,
  closePendingDeposit,
  syncDepositSale,
} from "@/modules/asaas/deposit-sale";
import { depositMinutesLeft, type DepositStatus } from "@/modules/asaas/rules";
import {
  linkToPaidPackage,
  paidPackageCredits,
  syncSessionInstallment,
} from "@/modules/finance/session-links";
import { ANONYMIZED_NAME } from "@/modules/patients/patients";
import { findBlocksAndHours } from "@/modules/schedule/schedule";
import { formatLocal } from "@/modules/schedule/time";

import {
  APPOINTMENT_STATUSES,
  type AppointmentFormValues,
  type CancellationReason,
  CANCELLATION_REASON_LABELS,
  canTransition,
  isEditableStatus,
  serviceLabel,
  type Status,
} from "./fields";
import { extraNamesSql } from "./extras";
import { checkWarnings, type Warning } from "./rules";

// Data functions for the admin agenda of one clinic: every function takes the
// clinicId from the session and never reads or writes another clinic. Every
// write runs in one transaction that takes, in this order: the clinic's
// agenda advisory lock, the patient row
// FOR SHARE, the appointment row FOR UPDATE (updates only), then reads the
// service and the extra procedures. Patient names and labels never go to audit_logs or into error
// messages; audit `changes` hold ids, ISO instants, durations and codes only.

export type AppointmentResult =
  | {
      ok: true;
      id: string;
      // Asaas accepted the deposit refund, but it waits for the owner's
      // approval in the Asaas app.
      refundPending?: boolean;
    }
  | {
      ok: false;
      fieldErrors?: Record<string, string>;
      formError?: string;
      warnings?: Warning[];
      // Asaas refused to refund the deposit: the owner may cancel without it.
      refundFailed?: boolean;
      // The page is out of date (a Pix deposit got paid meanwhile): the
      // client refreshes it.
      stale?: boolean;
    };

export type AppointmentRecord = {
  id: string;
  patientId: string;
  patientName: string;
  patientAnonymized: boolean;
  patientPhotoId: string | null;
  serviceId: string;
  serviceName: string;
  isFlexible: boolean;
  professionalId: string;
  professionalName: string;
  customLabel: string | null;
  startsAt: Date;
  endsAt: Date;
  durationMinutes: number;
  // The main service's own duration, copied when booked (the total above may
  // have been edited since).
  serviceDurationMinutes: number;
  status: Status;
  source: "online" | "admin";
  cancellationReason: CancellationReason | null;
  confirmedAt: Date | null;
  // The WhatsApp reminder the day before: asked for, and whether it already
  // went out for the current start.
  whatsappReminder: boolean;
  reminderLeadMinutes: number;
  reminderSent: boolean;
  // Her answer to the reminder ("1" or "2"), if any.
  patientReply: "confirmed" | "declined" | null;
  editable: boolean;
  allowedTransitions: Status[];
  // The other procedures of the block, in order; `active` is whether the
  // service is still bookable (it and its category are active).
  extras: {
    serviceId: string;
    name: string;
    durationMinutes: number;
    active: boolean;
  }[];
  // A session of a package (a sale_sessions row points to it).
  inPackage: boolean;
  // The Pix deposit of an online booking. Absent when it has none (and
  // always while Asaas is off).
  deposit?: AppointmentDeposit;
};

export type AppointmentDeposit = {
  status: DepositStatus;
  amountCents: number;
  expiresAt: Date;
};

export type CalendarEvent = {
  id: string;
  // "Name · Service" (plus " · Online" for an online booking), for the list
  // view and the accessible name.
  title: string;
  patientLabel: string;
  serviceLabel: string;
  start: string;
  end: string;
  status: Status;
  editable: boolean;
  // Booked by the client through the clinic link (source online).
  online: boolean;
  professionalId: string;
  professionalName: string;
  // Requested and holding the slot until its Pix deposit is paid: the
  // minutes left ("Aguardando sinal · N min"). Absent otherwise.
  depositMinutesLeft?: number;
  // The agenda import that created it, if any (screen 5 marks those).
  importId: string | null;
};

export type PatientAppointmentItem = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  serviceName: string;
  customLabel: string | null;
  status: Status;
};

export type RescheduleInput = {
  startsAt: Date;
  endsAt: Date;
  acknowledgeWarnings: boolean;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Arbitrary constant: every agenda write of a clinic serializes on it,
// together with a hash of the clinic id.
const AGENDA_LOCK = 7_204_512;

const MINUTE = 60_000;
const PATIENT_LIST_LIMIT = 10;

const NOT_FOUND = "Atendimento não encontrado.";
const NOT_EDITABLE = "Este atendimento não pode mais ser alterado.";
const ANONYMIZED = "Paciente anonimizado não pode ser agendado.";
const PATIENT_MISSING = "Escolha um paciente cadastrado.";
const SERVICE_MISSING = "Escolha um serviço cadastrado.";
const SERVICE_INACTIVE = "Serviço inativo.";
const PROFESSIONAL_MISSING = "Escolha uma profissional ativa da equipe.";
const LABEL_REQUIRED = "Informe o rótulo deste atendimento.";
const LABEL_FORBIDDEN = "Este serviço não usa rótulo.";
const OVERLAP_RACE = "Este horário conflita com outro atendimento.";
const REASON_REQUIRED = "Escolha o motivo do cancelamento.";
const EXTRA_REPEATED = "Não repita o mesmo procedimento.";
const EXTRA_FLEXIBLE = "O encaixe só pode ser o serviço principal.";
const PACKAGE_NO_EXTRAS = "Sessão de pacote não aceita outros procedimentos.";
const ALREADY_SUBMITTED =
  "Este formulário já foi enviado. Recarregue a página para criar outro agendamento.";

type Fail = Extract<AppointmentResult, { ok: false }>;

type ServiceRow = {
  id: string;
  name: string;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  isFlexible: boolean;
  bookable: boolean;
};

// Never lets driver details (which can echo values) out of this module.
function unexpected(error: unknown): Error {
  return new Error("Não foi possível salvar o agendamento.", { cause: error });
}

const formFail = (formError: string): Fail => ({ ok: false, formError });
const fieldFail = (field: string, message: string): Fail => ({
  ok: false,
  fieldErrors: { [field]: message },
});

const minutesBetween = (startsAt: Date, endsAt: Date) =>
  Math.round((endsAt.getTime() - startsAt.getTime()) / MINUTE);

const period = (startsAt: Date, endsAt: Date) => ({
  startsAt: startsAt.toISOString(),
  endsAt: endsAt.toISOString(),
  durationMinutes: minutesBetween(startsAt, endsAt),
});

export async function lockAgenda(tx: Tx, clinicId: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(${AGENDA_LOCK}, hashtext(${clinicId}))`,
  );
}

// The deposit sale follows the appointment, like the package installment.
// Nothing to do (and no query) while Asaas is off.
async function syncDeposit(
  tx: Tx,
  clinicId: string,
  id: string,
  now: Date,
): Promise<void> {
  if (asaasEnabled()) await syncDepositSale(tx, clinicId, id, now);
}

// Explicit names: Drizzle writes columns unqualified inside sql``.
const pendingDepositOf = sql`select 1 from asaas_deposits d
  where d.clinic_id = "appointments"."clinic_id"
    and d.appointment_id = "appointments"."id"
    and d.status = 'pending'`;

// When the pending deposit of the appointment expires; null without one.
function pendingDepositExpiry() {
  if (!asaasEnabled()) return sql<Date | null>`null`;
  return sql<Date | null>`(select d.expires_at from asaas_deposits d
    where d.clinic_id = "appointments"."clinic_id"
      and d.appointment_id = "appointments"."id"
      and d.status = 'pending')`.mapWith(asaasDeposits.expiresAt);
}

async function lockPatient(
  tx: Tx,
  clinicId: string,
  patientId: string,
): Promise<Fail | null> {
  const [patient] = await tx
    .select({ anonymizedAt: patients.anonymizedAt })
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)))
    .for("share");
  if (!patient) return fieldFail("patientId", PATIENT_MISSING);
  if (patient.anonymizedAt) return formFail(ANONYMIZED);
  return null;
}

// A service is bookable when it and its category are both active.
async function readService(
  tx: Tx,
  clinicId: string,
  serviceId: string,
): Promise<ServiceRow | undefined> {
  const [row] = await tx
    .select({
      id: services.id,
      name: services.name,
      durationMinutes: services.durationMinutes,
      bufferBeforeMinutes: services.bufferBeforeMinutes,
      bufferAfterMinutes: services.bufferAfterMinutes,
      isFlexible: services.isFlexible,
      bookable: sql<boolean>`${services.isActive} and ${serviceCategories.isActive}`,
    })
    .from(services)
    .innerJoin(serviceCategories, eq(services.categoryId, serviceCategories.id))
    .where(and(eq(services.id, serviceId), eq(services.clinicId, clinicId)))
    .limit(1);
  return row;
}

// `keptServiceId` is the appointment's current service, which stays allowed
// on edit even when it is no longer bookable.
function serviceRefusal(
  service: ServiceRow | undefined,
  customLabel: string | null,
  keptServiceId?: string,
): Fail | null {
  if (!service) return fieldFail("serviceId", SERVICE_MISSING);
  if (!service.bookable && service.id !== keptServiceId) {
    return fieldFail("serviceId", SERVICE_INACTIVE);
  }
  if (service.isFlexible && !customLabel) {
    return fieldFail("customLabel", LABEL_REQUIRED);
  }
  if (!service.isFlexible && customLabel) {
    return fieldFail("customLabel", LABEL_FORBIDDEN);
  }
  return null;
}

// Preparation of the main service before the block, cleanup of the last
// procedure after it (`last` is the main service when there are no extras).
function occupiedRange(
  startsAt: Date,
  endsAt: Date,
  service: ServiceRow,
  last: ServiceRow = service,
) {
  return {
    occupiedFrom: new Date(
      startsAt.getTime() - service.bufferBeforeMinutes * MINUTE,
    ),
    occupiedUntil: new Date(
      endsAt.getTime() + last.bufferAfterMinutes * MINUTE,
    ),
  };
}

// Validates the extra procedures of a block, in order. Ids are compared
// ignoring letter case, and a repeat of the main service or of another extra
// is refused before anything is read. `keptIds` are the extras the
// appointment already has, which stay allowed on edit even when they are no
// longer bookable.
async function readExtras(
  tx: Tx,
  clinicId: string,
  mainId: string,
  extraIds: readonly string[],
  keptIds: ReadonlySet<string> = new Set(),
): Promise<{ extras: ServiceRow[] } | { fail: Fail }> {
  const seen = new Set([mainId.toLowerCase()]);
  for (const id of extraIds) {
    if (seen.has(id.toLowerCase())) {
      return { fail: fieldFail("extraServiceIds", EXTRA_REPEATED) };
    }
    seen.add(id.toLowerCase());
  }
  const extras: ServiceRow[] = [];
  for (const id of extraIds) {
    const extra = UUID_PATTERN.test(id)
      ? await readService(tx, clinicId, id)
      : undefined;
    const message = !extra
      ? SERVICE_MISSING
      : extra.isFlexible
        ? EXTRA_FLEXIBLE
        : !extra.bookable && !keptIds.has(extra.id)
          ? SERVICE_INACTIVE
          : null;
    if (message || !extra) {
      return { fail: fieldFail("extraServiceIds", message!) };
    }
    extras.push(extra);
  }
  return { extras };
}

// The extras of an appointment, in order.
async function readExtraRows(tx: Tx, clinicId: string, appointmentId: string) {
  return tx
    .select({ serviceId: appointmentServices.serviceId })
    .from(appointmentServices)
    .where(
      and(
        eq(appointmentServices.appointmentId, appointmentId),
        eq(appointmentServices.clinicId, clinicId),
      ),
    )
    .orderBy(asc(appointmentServices.position));
}

function extraValues(
  clinicId: string,
  appointmentId: string,
  extras: readonly ServiceRow[],
) {
  return extras.map((extra, index) => ({
    clinicId,
    appointmentId,
    serviceId: extra.id,
    serviceName: extra.name,
    serviceDurationMinutes: extra.durationMinutes,
    position: index + 1,
  }));
}

// The professional an appointment goes to: the one asked for, when she is an
// active professional of this clinic, or the clinic's default one when none
// is asked for (a team of one has no selector). `keptId` is the
// appointment's current professional, who stays allowed on edit even when
// she is no longer active. Read under the agenda lock, which a deactivation
// also takes.
export async function professionalFor(
  tx: Tx,
  clinicId: string,
  requestedId: string | null,
  keptId?: string,
): Promise<{ id: string } | { fail: Fail }> {
  const missing = { fail: fieldFail("professionalId", PROFESSIONAL_MISSING) };
  if (requestedId === null) {
    if (keptId) return { id: keptId };
    const result = await tx.execute<{ id: string | null }>(
      sql`select default_professional(${clinicId}::uuid) as id`,
    );
    const id = result.rows[0]?.id;
    return id ? { id } : missing;
  }
  if (!UUID_PATTERN.test(requestedId)) return missing;
  if (requestedId === keptId) return { id: keptId };
  const [row] = await tx
    .select({ id: professionals.id })
    .from(professionals)
    .where(
      and(
        eq(professionals.id, requestedId),
        eq(professionals.clinicId, clinicId),
        eq(professionals.isActive, true),
      ),
    )
    .limit(1);
  return row ?? missing;
}

// Pre-check with the same '[)' semantics as appointments_no_overlap: only
// the same professional's appointments conflict. The message shows the
// other appointment's own times, never its patient.
async function overlapRefusal(
  tx: Tx,
  clinicId: string,
  professionalId: string,
  range: { occupiedFrom: Date; occupiedUntil: Date },
  excludeId?: string,
): Promise<Fail | null> {
  const [other] = await tx
    .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt })
    .from(appointments)
    .where(
      and(
        eq(appointments.clinicId, clinicId),
        eq(appointments.professionalId, professionalId),
        inArray(appointments.status, [...ACTIVE_APPOINTMENT_STATUSES]),
        lt(appointments.occupiedFrom, range.occupiedUntil),
        gt(appointments.occupiedUntil, range.occupiedFrom),
        excludeId ? ne(appointments.id, excludeId) : undefined,
      ),
    )
    .orderBy(asc(appointments.startsAt))
    .limit(1);
  if (!other) return null;
  return formFail(
    `Este horário conflita com outro atendimento das ${formatLocal(other.startsAt, "HH:mm")} às ${formatLocal(other.endsAt, "HH:mm")}.`,
  );
}

// Reads hours and blocks inside the transaction, only once every refusal
// has passed.
async function warningRefusal(
  tx: Tx,
  clinicId: string,
  startsAt: Date,
  endsAt: Date,
  now: Date,
  acknowledged: boolean,
): Promise<{ fail: Fail | null; codes: Warning["code"][] }> {
  const { hours, blocks } = await findBlocksAndHours(
    clinicId,
    { from: startsAt, to: endsAt },
    now,
    tx,
  );
  const warnings = checkWarnings({ startsAt, endsAt, hours, blocks, now });
  const codes = warnings.map((w) => w.code);
  if (warnings.length > 0 && !acknowledged) {
    return { fail: { ok: false, warnings }, codes };
  }
  return { fail: null, codes };
}

// Locks the patient, then the appointment. The patient id is read first
// without a lock; it never changes once the appointment exists. Status
// changes pass allowAnonymized: anonymization only rules out future active
// appointments, so past ones must stay correctable.
async function lockAppointment(
  tx: Tx,
  clinicId: string,
  id: string,
  options: { allowAnonymized?: boolean } = {},
) {
  const sameClinic = and(
    eq(appointments.id, id),
    eq(appointments.clinicId, clinicId),
  );
  const [ref] = await tx
    .select({ patientId: appointments.patientId })
    .from(appointments)
    .where(sameClinic);
  if (!ref) return { fail: formFail(NOT_FOUND) } as const;
  const patientFail = await lockPatient(tx, clinicId, ref.patientId);
  const skip = options.allowAnonymized && patientFail?.formError === ANONYMIZED;
  if (patientFail && !skip) {
    return {
      fail: patientFail.fieldErrors ? formFail(NOT_FOUND) : patientFail,
    } as const;
  }
  const [current] = await tx
    .select()
    .from(appointments)
    .where(sameClinic)
    .for("update");
  if (!current) return { fail: formFail(NOT_FOUND) } as const;
  return { current } as const;
}

function backstop(error: unknown): AppointmentResult {
  if (isAppointmentOverlapError(error)) return formFail(OVERLAP_RACE);
  throw unexpected(error);
}

const REPLAY_COLUMNS = {
  id: appointments.id,
  patientId: appointments.patientId,
  serviceId: appointments.serviceId,
  startsAt: appointments.startsAt,
};

// A repeated key is the same submit again only when it asks for the same
// patient, service and start. Anything else (say, a form restored by the
// browser's Back button) must not silently open the earlier appointment.
function replay(
  existing: {
    id: string;
    patientId: string;
    serviceId: string;
    startsAt: Date;
  },
  values: AppointmentFormValues,
): AppointmentResult {
  const same =
    existing.patientId === values.patientId &&
    existing.serviceId === values.serviceId &&
    existing.startsAt.getTime() === values.startsAt.getTime();
  return same ? { ok: true, id: existing.id } : formFail(ALREADY_SUBMITTED);
}

// Paid package sessions the patient can still schedule, per service id.
export async function listPatientPackageCredits(
  clinicId: string,
  patientId: string,
): Promise<Record<string, number>> {
  if (!UUID_PATTERN.test(patientId)) return {};
  const credits = await inClinic(clinicId, (tx) =>
    paidPackageCredits(tx, clinicId, patientId),
  );
  return Object.fromEntries(credits);
}

export async function createAppointment(
  clinicId: string,
  values: AppointmentFormValues,
  actorUserId: string,
  now: Date = new Date(),
): Promise<AppointmentResult> {
  if (!UUID_PATTERN.test(values.patientId)) {
    return fieldFail("patientId", PATIENT_MISSING);
  }
  if (!UUID_PATTERN.test(values.serviceId)) {
    return fieldFail("serviceId", SERVICE_MISSING);
  }
  if (!UUID_PATTERN.test(values.idempotencyKey)) {
    return formFail("Recarregue a página e tente de novo.");
  }
  try {
    return await inClinic(clinicId, async (tx): Promise<AppointmentResult> => {
      await lockAgenda(tx, clinicId);

      const [existing] = await tx
        .select(REPLAY_COLUMNS)
        .from(appointments)
        .where(
          and(
            eq(appointments.idempotencyKey, values.idempotencyKey),
            eq(appointments.clinicId, clinicId),
          ),
        )
        .limit(1);
      if (existing) return replay(existing, values);

      const patientFail = await lockPatient(tx, clinicId, values.patientId);
      if (patientFail) return patientFail;

      const service = await readService(tx, clinicId, values.serviceId);
      const serviceFail = serviceRefusal(service, values.customLabel);
      if (serviceFail || !service) return serviceFail!;

      const read = await readExtras(
        tx,
        clinicId,
        service.id,
        values.extraServiceIds,
      );
      if ("fail" in read) return read.fail;
      const { extras } = read;

      const professional = await professionalFor(
        tx,
        clinicId,
        values.professionalId,
      );
      if ("fail" in professional) return professional.fail;

      const occupied = occupiedRange(
        values.startsAt,
        values.endsAt,
        service,
        extras.at(-1),
      );
      const overlap = await overlapRefusal(
        tx,
        clinicId,
        professional.id,
        occupied,
      );
      if (overlap) return overlap;

      const warned = await warningRefusal(
        tx,
        clinicId,
        values.startsAt,
        values.endsAt,
        now,
        values.acknowledgeWarnings,
      );
      if (warned.fail) return warned.fail;

      const [row] = await tx
        .insert(appointments)
        .values({
          clinicId,
          patientId: values.patientId,
          professionalId: professional.id,
          serviceId: service.id,
          serviceName: service.name,
          serviceDurationMinutes: service.durationMinutes,
          customLabel: values.customLabel,
          startsAt: values.startsAt,
          endsAt: values.endsAt,
          ...occupied,
          status: "confirmed",
          source: "admin",
          confirmedAt: now,
          idempotencyKey: values.idempotencyKey,
          whatsappReminder: values.whatsappReminder === true,
          ...(values.reminderLeadMinutes !== undefined
            ? { reminderLeadMinutes: values.reminderLeadMinutes }
            : {}),
        })
        .returning({ id: appointments.id });
      if (extras.length > 0) {
        await tx
          .insert(appointmentServices)
          .values(extraValues(clinicId, row!.id, extras));
      }
      // With a paid package session left for this service, the appointment
      // is one of its sessions (same rule as the online booking).
      const saleItemId = await linkToPaidPackage(
        tx,
        clinicId,
        values.patientId,
        service.id,
        row!.id,
      );

      await tx.insert(auditLogs).values({
        clinicId,
        actorType: "admin",
        actorUserId,
        action: "appointment.created",
        entityType: "appointment",
        entityId: row!.id,
        changes: {
          patientId: values.patientId,
          professionalId: professional.id,
          serviceId: service.id,
          ...(extras.length > 0
            ? { extraServiceIds: extras.map((extra) => extra.id) }
            : {}),
          ...period(values.startsAt, values.endsAt),
          status: "confirmed",
          ...(warned.codes.length > 0 ? { warnings: warned.codes } : {}),
          ...(values.whatsappReminder
            ? {
                whatsappReminder: true,
                reminderLeadMinutes: values.reminderLeadMinutes,
              }
            : {}),
          ...(saleItemId ? { saleItemId } : {}),
        },
      });
      return { ok: true, id: row!.id };
    });
  } catch (error) {
    if (isUniqueViolation(error, "appointments_idempotency_key_unique")) {
      const [existing] = await inClinic(clinicId, (tx) =>
        tx
          .select(REPLAY_COLUMNS)
          .from(appointments)
          .where(
            and(
              eq(appointments.idempotencyKey, values.idempotencyKey),
              eq(appointments.clinicId, clinicId),
            ),
          )
          .limit(1),
      );
      if (existing) return replay(existing, values);
    }
    return backstop(error);
  }
}

export type SessionSlot = { startsAt: Date; endsAt: Date };

export type SessionSlotProblem = {
  index: number;
  kind: "conflict" | "warning";
  message: string;
};

export type SessionBatchResult =
  | { ok: true; ids: string[] }
  | { ok: false; formError?: string; problems?: SessionSlotProblem[] };

// Creates the sessions of a package in one go, inside the caller's
// transaction, which must already hold lockAgenda for the clinic. Checks
// every slot first, against the agenda and against the other slots, and
// inserts nothing when a slot conflicts, or when one falls outside business
// hours, on a block or in the past and the admin has not acknowledged it.
// Sessions are confirmed admin appointments, like the ones from the agenda.
export async function insertSessionAppointments(
  tx: Tx,
  clinicId: string,
  input: {
    patientId: string;
    serviceId: string;
    // Null or absent: the clinic's default professional.
    professionalId?: string | null;
    slots: SessionSlot[];
    acknowledgeWarnings: boolean;
  },
  actorUserId: string,
  now: Date = new Date(),
): Promise<SessionBatchResult> {
  const patientFail = await lockPatient(tx, clinicId, input.patientId);
  if (patientFail) {
    return { ok: false, formError: patientFail.formError ?? PATIENT_MISSING };
  }
  const service = await readService(tx, clinicId, input.serviceId);
  if (!service) return { ok: false, formError: SERVICE_MISSING };
  if (service.isFlexible) {
    return {
      ok: false,
      formError: "Este serviço não pode ser agendado em pacote.",
    };
  }
  const professional = await professionalFor(
    tx,
    clinicId,
    input.professionalId ?? null,
  );
  if ("fail" in professional) {
    return { ok: false, formError: PROFESSIONAL_MISSING };
  }

  const ranges = input.slots.map((slot) =>
    occupiedRange(slot.startsAt, slot.endsAt, service),
  );
  const problems: SessionSlotProblem[] = [];
  for (const [index, slot] of input.slots.entries()) {
    const range = ranges[index]!;
    const clash = ranges.findIndex(
      (other, j) =>
        j < index &&
        other.occupiedFrom < range.occupiedUntil &&
        other.occupiedUntil > range.occupiedFrom,
    );
    if (clash >= 0) {
      problems.push({
        index,
        kind: "conflict",
        message: `Conflita com a sessão ${clash + 1} desta lista.`,
      });
      continue;
    }
    const overlap = await overlapRefusal(tx, clinicId, professional.id, range);
    if (overlap) {
      problems.push({ index, kind: "conflict", message: overlap.formError! });
      continue;
    }
    const warned = await warningRefusal(
      tx,
      clinicId,
      slot.startsAt,
      slot.endsAt,
      now,
      input.acknowledgeWarnings,
    );
    for (const warning of warned.fail?.warnings ?? []) {
      problems.push({ index, kind: "warning", message: warning.message });
    }
  }
  if (problems.length > 0) return { ok: false, problems };

  const ids: string[] = [];
  for (const [index, slot] of input.slots.entries()) {
    const [row] = await tx
      .insert(appointments)
      .values({
        clinicId,
        patientId: input.patientId,
        professionalId: professional.id,
        serviceId: service.id,
        serviceName: service.name,
        serviceDurationMinutes: service.durationMinutes,
        customLabel: null,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        ...ranges[index]!,
        status: "confirmed",
        source: "admin",
        confirmedAt: now,
      })
      .returning({ id: appointments.id });
    ids.push(row!.id);
    await tx.insert(auditLogs).values({
      clinicId,
      actorType: "admin",
      actorUserId,
      action: "appointment.created",
      entityType: "appointment",
      entityId: row!.id,
      changes: {
        patientId: input.patientId,
        professionalId: professional.id,
        serviceId: service.id,
        ...period(slot.startsAt, slot.endsAt),
        status: "confirmed",
        package: true,
      },
    });
  }
  return { ok: true, ids };
}

// One appointment of a calendar import, inside the caller's transaction,
// which must already hold lockAgenda and have checked the patient and the
// professional. Business hours are not checked: her agenda was already
// booked. A flexible service goes in without a label (its name shows).
export async function insertImportedAppointment(
  tx: Tx,
  clinicId: string,
  input: {
    patientId: string;
    serviceId: string;
    professionalId: string;
    startsAt: Date;
    endsAt: Date;
    importId: string;
    importUid: string;
    whatsappReminder: boolean;
  },
  actorUserId: string,
  now: Date = new Date(),
): Promise<
  { ok: true; id: string } | { ok: false; kind: "conflict" | "service" }
> {
  const service = await readService(tx, clinicId, input.serviceId);
  if (!service?.bookable) return { ok: false, kind: "service" };
  const occupied = occupiedRange(input.startsAt, input.endsAt, service);
  if (await overlapRefusal(tx, clinicId, input.professionalId, occupied)) {
    return { ok: false, kind: "conflict" };
  }
  const [row] = await tx
    .insert(appointments)
    .values({
      clinicId,
      patientId: input.patientId,
      professionalId: input.professionalId,
      serviceId: service.id,
      serviceName: service.name,
      serviceDurationMinutes: service.durationMinutes,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      ...occupied,
      status: "confirmed",
      source: "admin",
      confirmedAt: now,
      whatsappReminder: input.whatsappReminder,
      reminderLeadMinutes: 1440,
      importId: input.importId,
      importUid: input.importUid,
    })
    .returning({ id: appointments.id });
  // The uid comes from the calendar file: it stays out of audit_logs.
  await tx.insert(auditLogs).values({
    clinicId,
    actorType: "admin",
    actorUserId,
    action: "appointment.imported",
    entityType: "appointment",
    entityId: row!.id,
    changes: {
      importId: input.importId,
      patientId: input.patientId,
      professionalId: input.professionalId,
      serviceId: service.id,
      ...period(input.startsAt, input.endsAt),
      status: "confirmed",
      ...(input.whatsappReminder
        ? { whatsappReminder: true, reminderLeadMinutes: 1440 }
        : {}),
    },
  });
  return { ok: true, id: row!.id };
}

// Changes the service, label, start and duration. The patient and the
// idempotency key in `values` are ignored. A change that touches the time
// or the service recomputes the occupied range with the service's current
// buffers.
export async function updateAppointment(
  clinicId: string,
  id: string,
  values: AppointmentFormValues,
  actorUserId: string,
  now: Date = new Date(),
): Promise<AppointmentResult> {
  if (!UUID_PATTERN.test(id)) return formFail(NOT_FOUND);
  if (!UUID_PATTERN.test(values.serviceId)) {
    return fieldFail("serviceId", SERVICE_MISSING);
  }
  try {
    return await inClinic(clinicId, async (tx): Promise<AppointmentResult> => {
      await lockAgenda(tx, clinicId);
      const locked = await lockAppointment(tx, clinicId, id);
      if (locked.fail) return locked.fail;
      const { current } = locked;
      if (!isEditableStatus(current.status)) return formFail(NOT_EDITABLE);

      const service = await readService(tx, clinicId, values.serviceId);
      const serviceFail = serviceRefusal(
        service,
        values.customLabel,
        current.serviceId,
      );
      if (serviceFail || !service) return serviceFail!;

      const currentExtras = await readExtraRows(tx, clinicId, id);
      if (values.extraServiceIds.length > 0) {
        const [session] = await tx
          .select({ id: saleSessions.id })
          .from(saleSessions)
          .where(
            and(
              eq(saleSessions.appointmentId, id),
              eq(saleSessions.clinicId, clinicId),
            ),
          )
          .limit(1);
        if (session) return formFail(PACKAGE_NO_EXTRAS);
      }
      const read = await readExtras(
        tx,
        clinicId,
        service.id,
        values.extraServiceIds,
        new Set(currentExtras.map((extra) => extra.serviceId)),
      );
      if ("fail" in read) return read.fail;
      const { extras } = read;

      const professional = await professionalFor(
        tx,
        clinicId,
        values.professionalId,
        current.professionalId,
      );
      if ("fail" in professional) return professional.fail;

      const serviceChanged = service.id !== current.serviceId;
      const professionalChanged = professional.id !== current.professionalId;
      const labelChanged = values.customLabel !== current.customLabel;
      // Undefined when the form had no checkbox: keep what was saved.
      const leadChanged =
        values.reminderLeadMinutes !== undefined &&
        values.reminderLeadMinutes !== current.reminderLeadMinutes;
      const reminderChanged =
        leadChanged ||
        (values.whatsappReminder !== undefined &&
          values.whatsappReminder !== current.whatsappReminder);
      const timeChanged =
        values.startsAt.getTime() !== current.startsAt.getTime() ||
        values.endsAt.getTime() !== current.endsAt.getTime();
      const extrasChanged =
        extras.length !== currentExtras.length ||
        extras.some(
          (extra, index) => extra.id !== currentExtras[index]!.serviceId,
        );
      if (
        !serviceChanged &&
        !professionalChanged &&
        !labelChanged &&
        !reminderChanged &&
        !timeChanged &&
        !extrasChanged
      ) {
        return { ok: true, id };
      }

      let occupied: { occupiedFrom: Date; occupiedUntil: Date } | undefined;
      if (
        serviceChanged ||
        timeChanged ||
        professionalChanged ||
        extrasChanged
      ) {
        occupied = occupiedRange(
          values.startsAt,
          values.endsAt,
          service,
          extras.at(-1),
        );
        const overlap = await overlapRefusal(
          tx,
          clinicId,
          professional.id,
          occupied,
          id,
        );
        if (overlap) return overlap;
      }

      let codes: Warning["code"][] = [];
      if (timeChanged) {
        const warned = await warningRefusal(
          tx,
          clinicId,
          values.startsAt,
          values.endsAt,
          now,
          values.acknowledgeWarnings,
        );
        if (warned.fail) return warned.fail;
        codes = warned.codes;
      }

      await tx
        .update(appointments)
        .set({
          serviceId: service.id,
          professionalId: professional.id,
          ...(serviceChanged
            ? {
                serviceName: service.name,
                serviceDurationMinutes: service.durationMinutes,
              }
            : {}),
          customLabel: values.customLabel,
          startsAt: values.startsAt,
          endsAt: values.endsAt,
          ...occupied,
          ...(reminderChanged
            ? {
                whatsappReminder: values.whatsappReminder,
                reminderLeadMinutes: values.reminderLeadMinutes,
              }
            : {}),
        })
        .where(
          and(eq(appointments.id, id), eq(appointments.clinicId, clinicId)),
        );
      // The panel role cannot UPDATE the extras: replace them.
      if (extrasChanged) {
        await tx
          .delete(appointmentServices)
          .where(
            and(
              eq(appointmentServices.appointmentId, id),
              eq(appointmentServices.clinicId, clinicId),
            ),
          );
        if (extras.length > 0) {
          await tx
            .insert(appointmentServices)
            .values(extraValues(clinicId, id, extras));
        }
      }

      const serviceChanges = serviceChanged
        ? {
            serviceChanged: true,
            fromServiceId: current.serviceId,
            toServiceId: service.id,
          }
        : {};
      const otherChanges = {
        ...(reminderChanged
          ? {
              whatsappReminder: values.whatsappReminder,
              reminderLeadMinutes: values.reminderLeadMinutes,
            }
          : {}),
        ...(labelChanged ? { labelChanged: true } : {}),
        ...(extrasChanged
          ? {
              extrasChanged: true,
              extraServiceIds: extras.map((extra) => extra.id),
            }
          : {}),
        ...(professionalChanged
          ? {
              fromProfessionalId: current.professionalId,
              toProfessionalId: professional.id,
            }
          : {}),
      };
      await tx.insert(auditLogs).values({
        clinicId,
        actorType: "admin",
        actorUserId,
        action: timeChanged ? "appointment.rescheduled" : "appointment.updated",
        entityType: "appointment",
        entityId: id,
        changes: timeChanged
          ? {
              from: period(current.startsAt, current.endsAt),
              to: period(values.startsAt, values.endsAt),
              ...serviceChanges,
              ...otherChanges,
              ...(codes.length > 0 ? { warnings: codes } : {}),
            }
          : { ...serviceChanges, ...otherChanges },
      });
      if (timeChanged) {
        await syncSessionInstallment(tx, clinicId, id);
        await syncDeposit(tx, clinicId, id, now);
      }
      return { ok: true, id };
    });
  } catch (error) {
    return backstop(error);
  }
}

// For drag and resize on the calendar: the same rules as an edit that keeps
// the service and the label.
export async function rescheduleAppointment(
  clinicId: string,
  id: string,
  input: RescheduleInput,
  actorUserId: string,
  now: Date = new Date(),
): Promise<AppointmentResult> {
  if (!UUID_PATTERN.test(id)) return formFail(NOT_FOUND);
  try {
    return await inClinic(clinicId, async (tx): Promise<AppointmentResult> => {
      await lockAgenda(tx, clinicId);
      const locked = await lockAppointment(tx, clinicId, id);
      if (locked.fail) return locked.fail;
      const { current } = locked;
      if (!isEditableStatus(current.status)) return formFail(NOT_EDITABLE);

      const service = await readService(tx, clinicId, current.serviceId);
      if (!service) return formFail(NOT_FOUND);

      if (
        input.startsAt.getTime() === current.startsAt.getTime() &&
        input.endsAt.getTime() === current.endsAt.getTime()
      ) {
        return { ok: true, id };
      }

      // Extras stay as they are; only the last procedure's cleanup matters.
      const lastExtra = (await readExtraRows(tx, clinicId, id)).at(-1);
      const last = lastExtra
        ? await readService(tx, clinicId, lastExtra.serviceId)
        : service;
      if (!last) return formFail(NOT_FOUND);

      const occupied = occupiedRange(
        input.startsAt,
        input.endsAt,
        service,
        last,
      );
      const overlap = await overlapRefusal(
        tx,
        clinicId,
        current.professionalId,
        occupied,
        id,
      );
      if (overlap) return overlap;

      const warned = await warningRefusal(
        tx,
        clinicId,
        input.startsAt,
        input.endsAt,
        now,
        input.acknowledgeWarnings,
      );
      if (warned.fail) return warned.fail;

      await tx
        .update(appointments)
        .set({ startsAt: input.startsAt, endsAt: input.endsAt, ...occupied })
        .where(
          and(eq(appointments.id, id), eq(appointments.clinicId, clinicId)),
        );
      await tx.insert(auditLogs).values({
        clinicId,
        actorType: "admin",
        actorUserId,
        action: "appointment.rescheduled",
        entityType: "appointment",
        entityId: id,
        changes: {
          from: period(current.startsAt, current.endsAt),
          to: period(input.startsAt, input.endsAt),
          ...(warned.codes.length > 0 ? { warnings: warned.codes } : {}),
        },
      });
      await syncSessionInstallment(tx, clinicId, id);
      await syncDeposit(tx, clinicId, id, now);
      return { ok: true, id };
    });
  } catch (error) {
    return backstop(error);
  }
}

const isReason = (value: unknown): value is CancellationReason =>
  typeof value === "string" && Object.hasOwn(CANCELLATION_REASON_LABELS, value);

// Runs inside the status change's transaction, after the appointment row is
// locked and the transition checked, before the row is written (the deposit
// side of a cancellation, see cancelWithDeposit).
export type StatusChangeHook = (tx: Tx) => Promise<void>;

// `fetchImpl` reaches Asaas only after the transaction commits: confirming
// by hand a booking still waiting for its Pix deposit, or cancelling it,
// cancels that charge. `cancelledBy` defaults to the clinic.
export async function changeAppointmentStatus(
  clinicId: string,
  id: string,
  input: {
    to: Status;
    reason?: CancellationReason;
    cancelledBy?: "clinic" | "patient";
  },
  actorUserId: string,
  now: Date = new Date(),
  fetchImpl: Fetch = fetch,
  inTx?: StatusChangeHook,
): Promise<AppointmentResult> {
  if (!UUID_PATTERN.test(id)) return formFail(NOT_FOUND);
  if (!APPOINTMENT_STATUSES.includes(input.to)) {
    return fieldFail("to", "Escolha o novo status.");
  }
  if (input.to === "cancelled" && !isReason(input.reason)) {
    return fieldFail("reason", REASON_REQUIRED);
  }
  // Set inside the transaction; the cast keeps TS from narrowing it to null.
  let chargeToCancel = null as string | null;
  let result: AppointmentResult;
  try {
    result = await inClinic(
      clinicId,
      async (tx): Promise<AppointmentResult> => {
        await lockAgenda(tx, clinicId);
        const locked = await lockAppointment(tx, clinicId, id, {
          allowAnonymized: true,
        });
        if (locked.fail) return locked.fail;
        const { current } = locked;

        const allowed = canTransition(
          current.status,
          input.to,
          current.startsAt,
          now,
        );
        if (!allowed.ok) return formFail(allowed.message);

        // Confirmed by hand (paid some other way): the deposit closes and no
        // sale is made for it. Cancelled while it waits for the Pix: the
        // deposit closes too. The charge goes once this commits.
        if (
          asaasEnabled() &&
          current.status === "requested" &&
          (input.to === "confirmed" || input.to === "cancelled")
        ) {
          chargeToCancel = await closePendingDeposit(
            tx,
            clinicId,
            id,
            input.to === "confirmed" ? "manual_confirm" : "clinic_cancelled",
            now,
          );
        }
        if (inTx) await inTx(tx);

        const reason = input.to === "cancelled" ? input.reason! : undefined;
        await tx
          .update(appointments)
          .set({
            status: input.to,
            ...(input.to === "confirmed" ? { confirmedAt: now } : {}),
            ...(reason
              ? {
                  cancelledAt: now,
                  cancelledBy: input.cancelledBy ?? "clinic",
                  cancellationReason: reason,
                }
              : {}),
          })
          .where(
            and(eq(appointments.id, id), eq(appointments.clinicId, clinicId)),
          );
        await tx.insert(auditLogs).values({
          clinicId,
          actorType: "admin",
          actorUserId,
          action: "appointment.status_changed",
          entityType: "appointment",
          entityId: id,
          changes: {
            from: current.status,
            to: input.to,
            ...(reason ? { reason } : {}),
          },
        });
        await syncSessionInstallment(tx, clinicId, id);
        await syncDeposit(tx, clinicId, id, now);
        return { ok: true, id };
      },
    );
  } catch (error) {
    return backstop(error);
  }
  if (result.ok && chargeToCancel) {
    await cancelChargeQuietly(clinicId, chargeToCancel, fetchImpl);
  }
  return result;
}

// The nickname, else the first word of the name. Anonymized patients only
// have past appointments, shown with the fixed label.
function displayName(patient: {
  name: string;
  nickname: string | null;
  anonymizedAt: Date | null;
}): string {
  if (patient.anonymizedAt) return ANONYMIZED_NAME;
  const nickname = patient.nickname?.trim();
  if (nickname) return nickname;
  return patient.name.trim().split(/\s+/)[0] ?? patient.name;
}

// The appointment's professional; the composite key keeps it in the clinic.
const professionalJoin = and(
  eq(professionals.clinicId, appointments.clinicId),
  eq(professionals.id, appointments.professionalId),
);

export async function getAppointment(
  clinicId: string,
  id: string,
  now: Date = new Date(),
): Promise<AppointmentRecord | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const found = await inClinic(clinicId, async (tx) => {
    const [main] = await tx
      .select({
        id: appointments.id,
        patientId: appointments.patientId,
        patientName: patients.name,
        patientPhotoId: userPhotos.id,
        anonymizedAt: patients.anonymizedAt,
        serviceId: appointments.serviceId,
        serviceName: appointments.serviceName,
        serviceDurationMinutes: appointments.serviceDurationMinutes,
        isFlexible: services.isFlexible,
        professionalId: appointments.professionalId,
        professionalName: professionals.name,
        customLabel: appointments.customLabel,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        source: appointments.source,
        cancellationReason: appointments.cancellationReason,
        confirmedAt: appointments.confirmedAt,
        whatsappReminder: appointments.whatsappReminder,
        reminderLeadMinutes: appointments.reminderLeadMinutes,
        reminderSentFor: appointments.reminderSentFor,
        patientReply: appointments.patientReply,
      })
      .from(appointments)
      .innerJoin(patients, eq(appointments.patientId, patients.id))
      .leftJoin(userPhotos, eq(userPhotos.userId, patients.userId))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(professionals, professionalJoin)
      .where(and(eq(appointments.id, id), eq(appointments.clinicId, clinicId)))
      .limit(1);
    if (!main) return null;
    const extras = await tx
      .select({
        serviceId: appointmentServices.serviceId,
        name: appointmentServices.serviceName,
        durationMinutes: appointmentServices.serviceDurationMinutes,
        active: sql<boolean>`${services.isActive} and ${serviceCategories.isActive}`,
      })
      .from(appointmentServices)
      .innerJoin(
        services,
        and(
          eq(services.clinicId, appointmentServices.clinicId),
          eq(services.id, appointmentServices.serviceId),
        ),
      )
      .innerJoin(
        serviceCategories,
        eq(services.categoryId, serviceCategories.id),
      )
      .where(
        and(
          eq(appointmentServices.appointmentId, id),
          eq(appointmentServices.clinicId, clinicId),
        ),
      )
      .orderBy(asc(appointmentServices.position));
    const [session] = await tx
      .select({ id: saleSessions.id })
      .from(saleSessions)
      .where(
        and(
          eq(saleSessions.appointmentId, id),
          eq(saleSessions.clinicId, clinicId),
        ),
      )
      .limit(1);
    const [deposit] = asaasEnabled()
      ? await tx
          .select({
            status: asaasDeposits.status,
            amountCents: asaasDeposits.amountCents,
            expiresAt: asaasDeposits.expiresAt,
          })
          .from(asaasDeposits)
          .where(
            and(
              eq(asaasDeposits.appointmentId, id),
              eq(asaasDeposits.clinicId, clinicId),
            ),
          )
      : [];
    return { row: main, extras, inPackage: Boolean(session), deposit };
  });
  if (!found) return null;
  const { row, extras, inPackage, deposit } = found;
  // Anonymized patients cannot be (re)scheduled, but their appointments
  // still take status corrections.
  const writable = !row.anonymizedAt;
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.anonymizedAt ? ANONYMIZED_NAME : row.patientName,
    patientAnonymized: Boolean(row.anonymizedAt),
    patientPhotoId: row.patientPhotoId,
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    isFlexible: row.isFlexible,
    professionalId: row.professionalId,
    professionalName: row.professionalName,
    customLabel: row.customLabel,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    durationMinutes: minutesBetween(row.startsAt, row.endsAt),
    serviceDurationMinutes: row.serviceDurationMinutes,
    status: row.status,
    source: row.source,
    cancellationReason: isReason(row.cancellationReason)
      ? row.cancellationReason
      : null,
    confirmedAt: row.confirmedAt,
    whatsappReminder: row.whatsappReminder,
    reminderLeadMinutes: row.reminderLeadMinutes,
    patientReply:
      row.patientReply === "confirmed" || row.patientReply === "declined"
        ? row.patientReply
        : null,
    reminderSent:
      row.reminderSentFor !== null &&
      row.reminderSentFor.getTime() === row.startsAt.getTime(),
    editable: writable && isEditableStatus(row.status),
    allowedTransitions: APPOINTMENT_STATUSES.filter(
      (to) => canTransition(row.status, to, row.startsAt, now).ok,
    ),
    extras,
    inPackage,
    ...(deposit ? { deposit } : {}),
  };
}

const calendarColumns = {
  id: appointments.id,
  startsAt: appointments.startsAt,
  endsAt: appointments.endsAt,
  status: appointments.status,
  source: appointments.source,
  serviceName: appointments.serviceName,
  customLabel: appointments.customLabel,
  extraNames: extraNamesSql,
  name: patients.name,
  nickname: patients.nickname,
  anonymizedAt: patients.anonymizedAt,
  professionalId: appointments.professionalId,
  professionalName: professionals.name,
  importId: appointments.importId,
};

function toCalendarEvent(row: {
  id: string;
  startsAt: Date;
  endsAt: Date;
  status: Status;
  source: "admin" | "online";
  serviceName: string;
  customLabel: string | null;
  extraNames: string[];
  name: string;
  nickname: string | null;
  anonymizedAt: Date | null;
  professionalId: string;
  professionalName: string;
  importId: string | null;
}): CalendarEvent {
  const patientLabel = displayName(row);
  const label = serviceLabel(
    row.customLabel ?? row.serviceName,
    row.extraNames,
  );
  const online = row.source === "online";
  return {
    id: row.id,
    title: `${patientLabel} · ${label}${online ? " · Online" : ""}`,
    patientLabel,
    serviceLabel: label,
    start: row.startsAt.toISOString(),
    end: row.endsAt.toISOString(),
    status: row.status,
    editable: !row.anonymizedAt && isEditableStatus(row.status),
    online,
    professionalId: row.professionalId,
    professionalName: row.professionalName,
    importId: row.importId,
  };
}

// Appointments that intersect [from, to), ordered by start. A requested one
// holding its slot for a Pix deposit carries the minutes left on the hold.
export async function listAppointmentsInRange(
  clinicId: string,
  input: {
    from: Date;
    to: Date;
    includeCancelled: boolean;
  },
  now: Date = new Date(),
): Promise<CalendarEvent[]> {
  const rows = await inClinic(clinicId, (tx) =>
    tx
      .select({ ...calendarColumns, depositExpiresAt: pendingDepositExpiry() })
      .from(appointments)
      .innerJoin(patients, eq(appointments.patientId, patients.id))
      .innerJoin(professionals, professionalJoin)
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          lt(appointments.startsAt, input.to),
          gt(appointments.endsAt, input.from),
          input.includeCancelled
            ? undefined
            : ne(appointments.status, "cancelled"),
        ),
      )
      .orderBy(asc(appointments.startsAt), asc(appointments.id)),
  );
  return rows.map(({ depositExpiresAt, ...row }) => {
    const event = toCalendarEvent(row);
    return depositExpiresAt && row.status === "requested"
      ? {
          ...event,
          depositMinutesLeft: depositMinutesLeft(depositExpiresAt, now),
        }
      : event;
  });
}

export type RequestedItem = CalendarEvent & { requiresApproval: boolean };

// A booking holding its slot for a Pix deposit resolves itself (paid or
// expired): it is not waiting for the admin.
const pendingFrom = (clinicId: string, now: Date) =>
  and(
    eq(appointments.clinicId, clinicId),
    eq(appointments.status, "requested"),
    gte(appointments.startsAt, now),
    asaasEnabled() ? sql`not exists (${pendingDepositOf})` : undefined,
  );

// Requested appointments that start at or after `now`, ordered by start:
// the ones still waiting for the admin's confirmation.
export async function listRequestedFrom(
  clinicId: string,
  now: Date = new Date(),
): Promise<RequestedItem[]> {
  const rows = await inClinic(clinicId, (tx) =>
    tx
      .select({
        ...calendarColumns,
        requiresApproval: services.requiresApproval,
      })
      .from(appointments)
      .innerJoin(patients, eq(appointments.patientId, patients.id))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(professionals, professionalJoin)
      .where(pendingFrom(clinicId, now))
      .orderBy(asc(appointments.startsAt), asc(appointments.id)),
  );
  return rows.map((row) => ({
    ...toCalendarEvent(row),
    requiresApproval: row.requiresApproval,
  }));
}

// How many of those there are, for the menu badge.
export async function countRequestedFrom(
  clinicId: string,
  now: Date = new Date(),
): Promise<number> {
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(appointments)
      .where(pendingFrom(clinicId, now)),
  );
  return row?.count ?? 0;
}

// Whether the clinic ever had an appointment, any status: the agenda shows
// the "import from the phone" highlight only before the first one.
export async function clinicHasAppointments(
  clinicId: string,
): Promise<boolean> {
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(eq(appointments.clinicId, clinicId))
      .limit(1),
  );
  return Boolean(row);
}

// The next and the latest appointments of a patient, every status included.
export async function listPatientAppointments(
  clinicId: string,
  patientId: string,
  now: Date = new Date(),
): Promise<{
  upcoming: PatientAppointmentItem[];
  past: PatientAppointmentItem[];
}> {
  if (!UUID_PATTERN.test(patientId)) return { upcoming: [], past: [] };
  const columns = {
    id: appointments.id,
    startsAt: appointments.startsAt,
    endsAt: appointments.endsAt,
    serviceName: appointments.serviceName,
    customLabel: appointments.customLabel,
    extraNames: extraNamesSql,
    status: appointments.status,
  };
  // One transaction runs one query at a time: each is awaited in turn.
  const [upcoming, past] = await inClinic(clinicId, async (tx) =>
    Promise.all([
      await tx
        .select(columns)
        .from(appointments)
        .where(
          and(
            eq(appointments.clinicId, clinicId),
            eq(appointments.patientId, patientId),
            gte(appointments.startsAt, now),
          ),
        )
        .orderBy(asc(appointments.startsAt), asc(appointments.id))
        .limit(PATIENT_LIST_LIMIT),
      await tx
        .select(columns)
        .from(appointments)
        .where(
          and(
            eq(appointments.clinicId, clinicId),
            eq(appointments.patientId, patientId),
            lt(appointments.startsAt, now),
          ),
        )
        .orderBy(desc(appointments.startsAt), desc(appointments.id))
        .limit(PATIENT_LIST_LIMIT),
    ]),
  );
  const labelled = ({
    extraNames,
    ...item
  }: (typeof upcoming)[number]): PatientAppointmentItem => ({
    ...item,
    serviceName: serviceLabel(item.customLabel ?? item.serviceName, extraNames),
  });
  return { upcoming: upcoming.map(labelled), past: past.map(labelled) };
}
