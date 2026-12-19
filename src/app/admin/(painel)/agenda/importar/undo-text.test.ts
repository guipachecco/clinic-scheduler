import { describe, expect, it } from "vitest";

import { deadlineText, undoSentences } from "./undo-text";

const none = {
  past: 0,
  changed: 0,
  paid: 0,
  sold: 0,
  clinicalRecord: 0,
  other: 0,
};

describe("undoSentences", () => {
  it("says what left and why each kept appointment stayed, in the right number", () => {
    const text = undoSentences({
      ok: true,
      removedAppointments: 3,
      keptAppointments: { ...none, paid: 2, past: 1 },
      removedPatients: 1,
      keptPatients: 2,
    });
    expect(text.title).toBe("3 atendimentos saíram da sua agenda");
    expect(text.lines).toEqual([
      "1 atendimento ficou porque já aconteceu.",
      "2 atendimentos ficaram porque já têm pagamento.",
      "1 cliente nova saiu da sua lista.",
      "2 clientes ficaram porque já têm outro atendimento ou cadastro.",
    ]);
  });

  it("has no extra lines when everything left", () => {
    const text = undoSentences({
      ok: true,
      removedAppointments: 1,
      keptAppointments: none,
      removedPatients: 0,
      keptPatients: 0,
    });
    expect(text).toEqual({
      title: "1 atendimento saiu da sua agenda",
      lines: [],
    });
  });
});

describe("deadlineText", () => {
  it("names today or tomorrow in the clinic's time", () => {
    const now = new Date("2026-12-18T13:00:00Z"); // 10:00 in São Paulo
    expect(deadlineText(new Date("2026-12-19T01:40:00Z"), now)).toBe(
      "Disponível até hoje, 22:40",
    );
    expect(deadlineText(new Date("2026-12-19T13:00:00Z"), now)).toBe(
      "Disponível até amanhã, 10:00",
    );
  });
});
