import { DateTime } from "luxon";

import type { UndoResult } from "@/modules/agenda-import/undo";
import { CLINIC_TIME_ZONE } from "@/modules/schedule/time";

// Texts of the undo: its deadline and what left or stayed.

export type Undone = Extract<UndoResult, { ok: true }>;

// "Disponível até amanhã, 22:40".
export function deadlineText(until: Date, now = new Date()) {
  const at = DateTime.fromJSDate(until, { zone: CLINIC_TIME_ZONE });
  const today = DateTime.fromJSDate(now, { zone: CLINIC_TIME_ZONE });
  const day = at.hasSame(today, "day")
    ? "hoje"
    : at.hasSame(today.plus({ days: 1 }), "day")
      ? "amanhã"
      : at.toFormat("dd/MM");
  return `Disponível até ${day}, ${at.toFormat("HH:mm")}`;
}

// What left and what stayed, one sentence per reason, singular or plural.
export function undoSentences(result: Undone): {
  title: string;
  lines: string[];
} {
  const n = result.removedAppointments;
  const title =
    n === 1
      ? "1 atendimento saiu da sua agenda"
      : `${n} atendimentos saíram da sua agenda`;
  const kept = result.keptAppointments;
  const reasons: [number, string, string][] = [
    [kept.past, "porque já aconteceu", "porque já aconteceram"],
    [kept.changed, "porque foi mexido depois", "porque foram mexidos depois"],
    [kept.paid, "porque já tem pagamento", "porque já têm pagamento"],
    [kept.sold, "porque já tem venda", "porque já têm venda"],
    [
      kept.clinicalRecord,
      "porque já tem prontuário",
      "porque já têm prontuário",
    ],
    [
      kept.other,
      "porque está ligado a outro registro",
      "porque estão ligados a outros registros",
    ],
  ];
  const lines = reasons
    .filter(([count]) => count > 0)
    .map(([count, one, many]) =>
      count === 1
        ? `1 atendimento ficou ${one}.`
        : `${count} atendimentos ficaram ${many}.`,
    );
  if (result.removedPatients > 0) {
    lines.push(
      result.removedPatients === 1
        ? "1 cliente nova saiu da sua lista."
        : `${result.removedPatients} clientes novas saíram da sua lista.`,
    );
  }
  if (result.keptPatients > 0) {
    lines.push(
      result.keptPatients === 1
        ? "1 cliente ficou porque já tem outro atendimento ou cadastro."
        : `${result.keptPatients} clientes ficaram porque já têm outro atendimento ou cadastro.`,
    );
  }
  return { title, lines };
}
