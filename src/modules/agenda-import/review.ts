import "server-only";

import { and, eq, gt, inArray, isNotNull, isNull, lt } from "drizzle-orm";

import { inClinic, type Tx } from "@/db/client";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  appointments,
  patients,
  serviceCategories,
  services,
} from "@/db/schema";
import { checkWarnings } from "@/modules/appointments/rules";
import { normalizeName } from "@/modules/patients/fields";
import { findBlocksAndHours } from "@/modules/schedule/schedule";

import type { CalendarEvent } from "./ics";
import { readTitle } from "./title";

// The review list of a calendar import ("Conferir"): one row per event, the
// client and service it matched, and why it cannot go in yet. Rows travel to
// the browser and back, so checkRows trusts nothing in them but the times,
// the texts and `checked`, and re-reads every id from this clinic.

export type ReviewProblem =
  | "none"
  | "missing_service"
  | "missing_name"
  | "choose_patient"
  | "conflict"
  | "already_imported"
  | "all_day";

// Dates in ISO. patientId null with no choices = a new patient. endsAt equal
// to startsAt means the event had no end: it becomes the service duration
// once the row has a service.
export type ReviewRow = {
  uid: string;
  startsAt: string;
  endsAt: string;
  original: string;
  name: string;
  phone: string | null;
  serviceId: string | null;
  patientId: string | null;
  patientChoices: { id: string; name: string }[];
  checked: boolean;
  problem: ReviewProblem;
  conflictWith: string | null;
  // The warning the agenda shows: outside business hours or on a block.
  outsideHours: boolean;
};

type ReviewService = {
  id: string;
  name: string;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
};

const MINUTE = 60_000;

// Same filter as listActiveServices, but inside the caller's transaction.
function readServices(tx: Tx, clinicId: string): Promise<ReviewService[]> {
  return tx
    .select({
      id: services.id,
      name: services.name,
      durationMinutes: services.durationMinutes,
      bufferBeforeMinutes: services.bufferBeforeMinutes,
      bufferAfterMinutes: services.bufferAfterMinutes,
    })
    .from(services)
    .innerJoin(serviceCategories, eq(services.categoryId, serviceCategories.id))
    .where(
      and(
        eq(services.clinicId, clinicId),
        eq(services.isActive, true),
        eq(serviceCategories.isActive, true),
      ),
    );
}

function parseDate(iso: string): Date {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error("Horário inválido.");
  return date;
}

async function check(
  tx: Tx,
  clinicId: string,
  input: ReviewRow[],
  professionalId: string,
  serviceList: ReviewService[],
  now: Date,
): Promise<ReviewRow[]> {
  if (input.length === 0) return [];
  const byId = new Map(serviceList.map((s) => [s.id, s]));

  // Pass 1: service, times and occupied range of each row, without reads.
  const rows = input.map((row) => {
    const service = row.serviceId ? byId.get(row.serviceId) : undefined;
    const startsAt = parseDate(row.startsAt);
    let endsAt = parseDate(row.endsAt);
    if (endsAt < startsAt) throw new Error("Horário inválido.");
    if (endsAt.getTime() === startsAt.getTime() && service) {
      endsAt = new Date(startsAt.getTime() + service.durationMinutes * MINUTE);
    }
    const normalized = normalizeName(row.name);
    return {
      row,
      service,
      startsAt,
      endsAt,
      normalized,
      from: new Date(
        startsAt.getTime() - (service?.bufferBeforeMinutes ?? 0) * MINUTE,
      ),
      until: new Date(
        endsAt.getTime() + (service?.bufferAfterMinutes ?? 0) * MINUTE,
      ),
    };
  });

  // One read per table: candidate patients, used uids, active appointments
  // of the professional in the whole span, and hours/blocks.
  const names = [...new Set(rows.map((r) => r.normalized))].filter(Boolean);
  const uids = rows.map((r) => r.row.uid);
  const from = new Date(Math.min(...rows.map((r) => r.from.getTime())));
  const until = new Date(Math.max(...rows.map((r) => r.until.getTime())));
  const candidates =
    names.length === 0
      ? []
      : await tx
          .select({
            id: patients.id,
            name: patients.name,
            nameNormalized: patients.nameNormalized,
            phone: patients.phone,
          })
          .from(patients)
          .where(
            and(
              eq(patients.clinicId, clinicId),
              isNull(patients.anonymizedAt),
              isNull(patients.pendingLinkPatientId),
              inArray(patients.nameNormalized, names),
            ),
          )
          .orderBy(patients.createdAt, patients.id);
  const imported = await tx
    .select({ uid: appointments.importUid })
    .from(appointments)
    .where(
      and(
        eq(appointments.clinicId, clinicId),
        isNotNull(appointments.importUid),
        inArray(appointments.importUid, uids),
      ),
    );
  const busy = await tx
    .select({
      from: appointments.occupiedFrom,
      until: appointments.occupiedUntil,
      name: patients.name,
    })
    .from(appointments)
    .innerJoin(patients, eq(appointments.patientId, patients.id))
    .where(
      and(
        eq(appointments.clinicId, clinicId),
        eq(appointments.professionalId, professionalId),
        inArray(appointments.status, [...ACTIVE_APPOINTMENT_STATUSES]),
        lt(appointments.occupiedFrom, until),
        gt(appointments.occupiedUntil, from),
      ),
    );
  const { hours, blocks } = await findBlocksAndHours(
    clinicId,
    { from, to: until },
    now,
    tx,
  );
  const usedUids = new Set(imported.map((r) => r.uid));

  // Pass 2, by start time: the earlier row wins a conflict between rows.
  const order = rows
    .map((_, i) => i)
    .sort((a, b) => rows[a]!.startsAt.getTime() - rows[b]!.startsAt.getTime());
  const taken: { from: Date; until: Date; name: string }[] = [];
  const out: ReviewRow[] = [];
  for (const i of order) {
    const r = rows[i]!;
    const { row } = r;

    // With a phone, phone + name (as the patient form does); else the name.
    const sameName = candidates.filter(
      (p) => p.nameNormalized === r.normalized,
    );
    // A phone that finds no one falls back to same-name patients without a
    // phone (like the online signup), so each import does not duplicate her.
    const byPhone = sameName.filter((p) => p.phone === row.phone);
    const matches = !row.phone
      ? sameName
      : byPhone.length > 0
        ? byPhone
        : sameName.filter((p) => p.phone === null);
    const choices = matches.map((p) => ({ id: p.id, name: p.name }));
    const patientId =
      matches.find((p) => p.id === row.patientId)?.id ??
      (matches.length === 1 ? matches[0]!.id : null);

    const allDay = row.problem === "all_day";
    const clash = r.service
      ? [...busy, ...taken].find((b) => b.from < r.until && b.until > r.from)
      : undefined;
    const problem: ReviewProblem = usedUids.has(row.uid)
      ? "already_imported"
      : allDay
        ? "all_day"
        : !r.normalized
          ? "missing_name"
          : !r.service
            ? "missing_service"
            : !patientId && matches.length > 1
              ? "choose_patient"
              : "none";
    const conflict = problem === "none" && clash ? clash : undefined;
    const finalProblem = conflict ? "conflict" : problem;
    const checked = row.checked && finalProblem === "none";
    if (checked) taken.push({ from: r.from, until: r.until, name: row.name });

    const warnings = allDay
      ? []
      : checkWarnings({
          startsAt: r.startsAt,
          endsAt: r.endsAt,
          hours,
          blocks,
          now,
        });
    out[i] = {
      ...row,
      endsAt: r.endsAt.toISOString(),
      serviceId: r.service?.id ?? null,
      patientId,
      patientChoices: matches.length > 1 ? choices : [],
      checked,
      problem: finalProblem,
      conflictWith: conflict?.name ?? null,
      outsideHours: warnings.some((w) => w.code !== "in_past"),
    };
  }
  return out;
}

export async function buildReview(
  clinicId: string,
  events: CalendarEvent[],
  opts: { professionalId: string; now: Date },
): Promise<{
  rows: ReviewRow[];
  services: { id: string; name: string; durationMinutes: number }[];
}> {
  return inClinic(clinicId, async (tx) => {
    const serviceList = await readServices(tx, clinicId);
    const rows = events.map((event): ReviewRow => {
      const title = readTitle(event.summary, event.description, serviceList);
      return {
        uid: event.uid,
        startsAt: event.startsAt.toISOString(),
        endsAt: (event.endsAt ?? event.startsAt).toISOString(),
        original: event.summary,
        name: title.name,
        phone: title.phone,
        serviceId: title.serviceId,
        patientId: null,
        patientChoices: [],
        checked: true,
        problem: event.allDay ? "all_day" : "none",
        conflictWith: null,
        outsideHours: false,
      };
    });
    return {
      rows: await check(
        tx,
        clinicId,
        rows,
        opts.professionalId,
        serviceList,
        opts.now,
      ),
      services: serviceList.map(({ id, name, durationMinutes }) => ({
        id,
        name,
        durationMinutes,
      })),
    };
  });
}

// Recomputes problem, conflictWith, outsideHours and the patient links after
// the owner's corrections. A row stays checked only with problem "none"; an
// all-day row keeps its problem (only the file knows it). Task 7 calls this
// again inside its own transaction.
export async function checkRows(
  clinicId: string,
  rows: ReviewRow[],
  opts: { professionalId: string },
  tx?: Tx,
): Promise<ReviewRow[]> {
  if (!tx) {
    return inClinic(clinicId, (t) => checkRows(clinicId, rows, opts, t));
  }
  if (rows.length === 0) return [];
  const serviceList = await readServices(tx, clinicId);
  return check(
    tx,
    clinicId,
    rows,
    opts.professionalId,
    serviceList,
    new Date(),
  );
}
