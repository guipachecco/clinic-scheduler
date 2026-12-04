import type { AnamnesisTemplate, Question, Section } from "./template";

// The questionnaires of the clinical module. Pure data, safe for client
// components. The ids are stored with the answers: never rename or reuse one.

const long = (id: string, label: string): Question => ({
  id,
  label,
  type: "long",
});

const text = (id: string, label: string): Question => ({
  id,
  label,
  type: "text",
});

const yesNo = (id: string, label: string, alert = false): Question => ({
  id,
  label,
  type: "single",
  options: [
    { value: "sim", label: "Sim", ...(alert ? { alert: true as const } : {}) },
    { value: "nao", label: "Não" },
  ],
});

const health: Section = {
  id: "saude",
  title: "Sua saúde",
  copy: true,
  questions: [
    yesNo("saude_gestante", "Está grávida ou amamentando?", true),
    yesNo("saude_alergia", "Tem alguma alergia?", true),
    long("saude_alergia_quais", "A quê?"),
    yesNo(
      "saude_anticoagulante",
      "Usa anticoagulante ou remédio que afina o sangue?",
      true,
    ),
    yesNo(
      "saude_isotretinoina",
      "Usou isotretinoína nos últimos 6 meses?",
      true,
    ),
    long("saude_medicamentos", "Quais remédios e suplementos usa?"),
    yesNo("saude_marcapasso", "Tem marca-passo ou implante eletrônico?", true),
    {
      id: "saude_condicoes",
      label: "Tem ou teve alguma destas condições?",
      type: "multi",
      options: [
        { value: "diabetes", label: "Diabetes", alert: true },
        { value: "pressao", label: "Pressão alta", alert: true },
        { value: "coracao", label: "Doença do coração", alert: true },
        { value: "epilepsia", label: "Epilepsia", alert: true },
        { value: "cancer", label: "Câncer", alert: true },
        { value: "autoimune", label: "Doença autoimune", alert: true },
        { value: "trombose", label: "Trombose", alert: true },
        { value: "queloide", label: "Queloide", alert: true },
        { value: "herpes", label: "Herpes", alert: true },
      ],
    },
    long("saude_cirurgias", "Já fez cirurgias? Quais e quando?"),
    text("saude_contato", "Contato de emergência (nome e telefone)"),
  ],
};

const remarks: Section = {
  id: "observacoes",
  title: "Para terminar",
  copy: false,
  questions: [
    long("observacoes_expectativa", "O que você espera do tratamento?"),
    long("observacoes_outros", "Quer contar mais alguma coisa?"),
  ],
};

function template(
  id: string,
  title: string,
  section: Omit<Section, "copy">,
): AnamnesisTemplate {
  return {
    id,
    title,
    sections: [health, { ...section, copy: true }, remarks],
  };
}

export const clinicalTemplates: Record<string, AnamnesisTemplate> = {
  "facial-v1": template("facial-v1", "Anamnese facial", {
    id: "facial",
    title: "Sua pele",
    questions: [
      long("facial_queixa", "O que incomoda na sua pele?"),
      long("facial_rotina", "Quais produtos usa no rosto?"),
      yesNo("facial_acidos", "Usa ácidos ou retinol?", true),
      yesNo(
        "facial_sol",
        "Tomou sol ou fez bronzeamento nos últimos 15 dias?",
        true,
      ),
      long("facial_procedimentos", "Quais procedimentos já fez no rosto?"),
    ],
  }),
  "corporal-v1": template("corporal-v1", "Anamnese corporal", {
    id: "corporal",
    title: "Seu corpo",
    questions: [
      long("corporal_queixa", "O que incomoda no seu corpo?"),
      yesNo("corporal_protese", "Tem prótese metálica ou DIU?", true),
      yesNo("corporal_varizes", "Tem varizes ou má circulação?", true),
      long(
        "corporal_habitos",
        "Como são sua alimentação, água, sono e exercícios?",
      ),
      long("corporal_procedimentos", "Quais procedimentos corporais já fez?"),
    ],
  }),
  "injetaveis-v1": template("injetaveis-v1", "Anamnese para injetáveis", {
    id: "injetaveis",
    title: "Injetáveis",
    questions: [
      long("injetaveis_area", "Quais áreas quer tratar?"),
      long(
        "injetaveis_previos",
        "Já fez toxina ou preenchimento? Quando e qual produto?",
      ),
      yesNo(
        "injetaveis_reacao",
        "Já teve reação a toxina, preenchedor ou anestésico?",
        true,
      ),
      yesNo("injetaveis_neuro", "Tem doença neuromuscular?", true),
      yesNo(
        "injetaveis_infeccao",
        "Está com infecção ou ferida na área?",
        true,
      ),
      yesNo(
        "injetaveis_vacina",
        "Tomou vacina ou fez tratamento dentário nos últimos 15 dias?",
        true,
      ),
    ],
  }),
  "odonto-v1": template("odonto-v1", "Anamnese odontológica", {
    id: "odonto",
    title: "Sua saúde bucal",
    questions: [
      long("odonto_queixa", "Qual é o motivo da consulta?"),
      yesNo("odonto_anestesia", "Já teve reação a anestesia?", true),
      yesNo("odonto_sangramento", "Sangra muito em cortes ou extrações?", true),
      yesNo(
        "odonto_bisfosfonato",
        "Usa ou usou remédio para osteoporose?",
        true,
      ),
      yesNo("odonto_bruxismo", "Range ou aperta os dentes?"),
      yesNo("odonto_gengiva", "A gengiva sangra ao escovar?"),
      yesNo("odonto_fumo", "Fuma?"),
    ],
  }),
};
