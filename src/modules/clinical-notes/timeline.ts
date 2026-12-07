import "server-only";

import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { DateTime } from "luxon";

import { STATUS_LABELS as ANAMNESIS_LABELS } from "@/app/admin/(painel)/pacientes/[id]/anamneses/labels";
import { inClinic } from "@/db/client";
import {
  anamneses,
  appointments,
  clinicalNotes,
  clinics,
  installments,
  patients,
  payments,
  receipts,
  sales,
} from "@/db/schema";
import { availableTemplates } from "@/modules/anamnesis/template";
import { STATUS_LABELS as APPOINTMENT_LABELS } from "@/modules/appointments/fields";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

import { NOTE_STATUS_LABELS } from "./fields";
import {
  mergeTimeline,
  type TimelineItem,
  type TimelineKind,
} from "./timeline-merge";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
// Intl puts a no-break space after "R$".
const formatMoney = (cents: number) =>
  money.format(cents / 100).replace(/\s/g, " ");

// The patient's history by date, from the existing tables: appointments,
// anamneses, session notes and (with finance) payments. Only titles, status
// and amounts: no clinical text. Null when the clinical module is off or the
// patient is not the clinic's. Each kind reads at most `limit` rows.
export async function getTimeline(
  clinicId: string,
  patientId: string,
  options: { kind: TimelineKind | null; finance: boolean; limit?: number },
): Promise<TimelineItem[] | null> {
  if (!UUID_PATTERN.test(patientId)) return null;
  const limit = options.limit ?? 100;
  const wants = (kind: TimelineKind) =>
    options.kind === null || options.kind === kind;
  const base = `/admin/pacientes/${patientId}`;

  return inClinic(clinicId, async (tx) => {
    const [clinic] = await tx
      .select({
        modules: clinics.modules,
        anamnesisTemplate: clinics.anamnesisTemplate,
      })
      .from(clinics)
      .where(eq(clinics.id, clinicId))
      .limit(1);
    if (!clinic?.modules.includes("clinical")) return null;
    const [patient] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)))
      .limit(1);
    if (!patient) return null;

    const groups: TimelineItem[][] = [];

    if (wants("appointment")) {
      const rows = await tx
        .select({
          id: appointments.id,
          startsAt: appointments.startsAt,
          serviceName: appointments.serviceName,
          status: appointments.status,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.clinicId, clinicId),
            eq(appointments.patientId, patientId),
          ),
        )
        .orderBy(desc(appointments.startsAt))
        .limit(limit);
      groups.push(
        rows.map((row) => ({
          kind: "appointment",
          id: row.id,
          on: DateTime.fromJSDate(row.startsAt, {
            zone: CLINIC_TIME_ZONE,
          }).toISODate()!,
          at: row.startsAt,
          title: row.serviceName,
          detail: APPOINTMENT_LABELS[row.status],
          href: `/admin/agenda/${row.id}`,
        })),
      );
    }

    const templates = new Map(
      availableTemplates(clinic).map((t) => [t.id, t.title]),
    );
    if (wants("anamnesis") && templates.size > 0) {
      const rows = await tx
        .select({
          id: anamneses.id,
          template: anamneses.template,
          takenOn: anamneses.takenOn,
          status: anamneses.status,
          updatedAt: anamneses.updatedAt,
        })
        .from(anamneses)
        .where(
          and(
            eq(anamneses.clinicId, clinicId),
            eq(anamneses.patientId, patientId),
            inArray(anamneses.template, [...templates.keys()]),
          ),
        )
        .orderBy(desc(anamneses.takenOn))
        .limit(limit);
      groups.push(
        rows.map((row) => ({
          kind: "anamnesis",
          id: row.id,
          on: row.takenOn,
          at: row.updatedAt,
          title: templates.get(row.template)!,
          detail: ANAMNESIS_LABELS[row.status],
          href: `${base}/anamneses/${row.id}`,
        })),
      );
    }

    if (wants("note")) {
      const rows = await tx
        .select({
          id: clinicalNotes.id,
          performedOn: clinicalNotes.performedOn,
          status: clinicalNotes.status,
          professionalName: clinicalNotes.professionalName,
          createdAt: clinicalNotes.createdAt,
        })
        .from(clinicalNotes)
        .where(
          and(
            eq(clinicalNotes.clinicId, clinicId),
            eq(clinicalNotes.patientId, patientId),
          ),
        )
        .orderBy(desc(clinicalNotes.performedOn))
        .limit(limit);
      groups.push(
        rows.map((row) => ({
          kind: "note",
          id: row.id,
          on: row.performedOn,
          at: row.createdAt,
          title: "Evolução",
          detail: `${NOTE_STATUS_LABELS[row.status]} · ${row.professionalName}`,
          href: `${base}/evolucoes/${row.id}`,
        })),
      );
    }

    if (options.finance && wants("payment")) {
      const received = await tx
        .select({
          id: receipts.id,
          on: receipts.receivedOn,
          at: receipts.createdAt,
          amountCents: receipts.amountCents,
          appointmentId: receipts.appointmentId,
        })
        .from(receipts)
        .where(
          and(
            eq(receipts.clinicId, clinicId),
            eq(receipts.patientId, patientId),
            isNull(receipts.reversedAt),
          ),
        )
        .orderBy(desc(receipts.receivedOn))
        .limit(limit);
      const paid = await tx
        .select({
          id: payments.id,
          on: payments.paidOn,
          at: payments.createdAt,
          amountCents: payments.amountCents,
          saleId: installments.saleId,
        })
        .from(payments)
        .innerJoin(installments, eq(payments.installmentId, installments.id))
        .innerJoin(sales, eq(installments.saleId, sales.id))
        .where(
          and(
            eq(payments.clinicId, clinicId),
            eq(sales.patientId, patientId),
            isNull(payments.reversedAt),
          ),
        )
        .orderBy(desc(payments.paidOn))
        .limit(limit);
      groups.push(
        received.map((row) => ({
          kind: "payment",
          id: row.id,
          on: row.on,
          at: row.at,
          title: "Pagamento",
          detail: formatMoney(row.amountCents),
          href: row.appointmentId ? `/admin/agenda/${row.appointmentId}` : null,
        })),
        paid.map((row) => ({
          kind: "payment",
          id: row.id,
          on: row.on,
          at: row.at,
          title: "Pagamento",
          detail: formatMoney(row.amountCents),
          href: `/admin/financeiro/vendas/${row.saleId}`,
        })),
      );
    }

    return mergeTimeline(groups, options.kind, limit);
  });
}
