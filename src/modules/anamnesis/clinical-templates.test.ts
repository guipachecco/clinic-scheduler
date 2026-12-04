import { describe, expect, it } from "vitest";

import { alertsOf } from "./alerts";
import {
  availableTemplates,
  CLINICAL_TEMPLATE_IDS,
  getTemplate,
  INTEGRATIVE_TEMPLATE_ID,
  isClinicalTemplate,
} from "./template";

const ids = (clinic: { anamnesisTemplate: string | null; modules: string[] }) =>
  availableTemplates(clinic).map((template) => template.id);

describe("available templates", () => {
  it("follows the clinic's own template and the clinical module", () => {
    expect(ids({ anamnesisTemplate: null, modules: [] })).toEqual([]);
    expect(
      ids({ anamnesisTemplate: INTEGRATIVE_TEMPLATE_ID, modules: [] }),
    ).toEqual([INTEGRATIVE_TEMPLATE_ID]);
    expect(ids({ anamnesisTemplate: null, modules: ["clinical"] })).toEqual([
      ...CLINICAL_TEMPLATE_IDS,
    ]);
    expect(
      ids({
        anamnesisTemplate: INTEGRATIVE_TEMPLATE_ID,
        modules: ["clinical"],
      }),
    ).toEqual([INTEGRATIVE_TEMPLATE_ID, ...CLINICAL_TEMPLATE_IDS]);
  });

  it("tells clinical templates from the integrative one", () => {
    expect(isClinicalTemplate("facial-v1")).toBe(true);
    expect(isClinicalTemplate(INTEGRATIVE_TEMPLATE_ID)).toBe(false);
  });
});

describe.each([...CLINICAL_TEMPLATE_IDS])("template %s", (id) => {
  const template = getTemplate(id)!;

  it("has unique section, question and option ids", () => {
    const sections = template.sections.map((s) => s.id);
    const questions = template.sections.flatMap((s) => s.questions);
    const questionIds = questions.map((q) => q.id);
    expect(new Set(sections).size).toBe(sections.length);
    expect(new Set(questionIds).size).toBe(questionIds.length);
    for (const q of questions) {
      if (!("options" in q)) continue;
      const values = q.options.map((o) => o.value);
      expect(new Set(values).size).toBe(values.length);
    }
  });

  it("has health first, its own section, then uncopied remarks", () => {
    expect(template.sections.map((s) => s.copy)).toEqual([true, true, false]);
    expect(template.sections[0]!.questions.map((q) => q.id)).toEqual([
      "saude_gestante",
      "saude_alergia",
      "saude_alergia_quais",
      "saude_anticoagulante",
      "saude_isotretinoina",
      "saude_medicamentos",
      "saude_marcapasso",
      "saude_condicoes",
      "saude_cirurgias",
      "saude_contato",
    ]);
  });
});

describe("health alerts", () => {
  const facial = getTemplate("facial-v1")!;

  it("names the question and the answer", () => {
    expect(alertsOf(facial, { saude_gestante: "sim" })).toEqual([
      "Está grávida ou amamentando?: Sim",
    ]);
  });

  it("lists every alarming option, in the template's order", () => {
    expect(
      alertsOf(facial, {
        facial_acidos: "sim",
        saude_condicoes: ["herpes", "diabetes"],
      }),
    ).toEqual([
      "Tem ou teve alguma destas condições?: Diabetes",
      "Tem ou teve alguma destas condições?: Herpes",
      "Usa ácidos ou retinol?: Sim",
    ]);
  });

  it("ignores harmless, missing and malformed answers", () => {
    expect(alertsOf(facial, { saude_gestante: "nao" })).toEqual([]);
    expect(alertsOf(facial, {})).toEqual([]);
    expect(alertsOf(facial, { saude_gestante: ["sim"] })).toEqual([]);
    expect(alertsOf(facial, { saude_condicoes: "herpes" })).toEqual([]);
  });
});
