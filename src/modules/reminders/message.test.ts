import { describe, expect, it } from "vitest";

import {
  anamnesisLinkText,
  confirmedText,
  declinedText,
  firstName,
  manualReminderText,
  optInCodeFrom,
  replyChoice,
  reminderParams,
  returnText,
  reminderText,
  templateText,
  whatsappLink,
  whatsappNumber,
} from "./message";

// Fictitious names and numbers only.
const ZONE = "America/Sao_Paulo";

describe("templateText", () => {
  it("drops line breaks, tabs and runs of spaces, which Meta refuses", () => {
    expect(templateText("Limpeza\nde  pele\t facial")).toBe(
      "Limpeza de pele facial",
    );
  });

  it("is never empty", () => {
    expect(templateText("   ")).toBe("-");
  });

  it("cuts long values", () => {
    const text = templateText("a".repeat(100), 10);
    expect(text).toHaveLength(10);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("reminderParams", () => {
  it("fills the six template variables in order", () => {
    const params = reminderParams({
      patientName: "  Maria  Souza Lima ",
      clinicName: "Clínica Teste",
      serviceName: "Design de sobrancelha",
      startsAt: new Date("2026-11-19T17:30:00Z"),
      timezone: ZONE,
      address: "Rua Fictícia, 100",
    });
    expect(params).toEqual([
      "Maria",
      "Clínica Teste",
      "quinta-feira, 19/11",
      "14:30",
      "Design de sobrancelha",
      "Rua Fictícia, 100",
    ]);
    expect(reminderText(params)).toBe(
      [
        "Olá, Maria.",
        "",
        "Este é um lembrete do seu horário na Clínica Teste:",
        "",
        "Data: quinta-feira, 19/11",
        "Horário: 14:30",
        "Serviço: Design de sobrancelha",
        "Endereço: Rua Fictícia, 100",
        "",
        "Caso não possa comparecer, pedimos que avise a clínica com antecedência.",
      ].join("\n"),
    );
  });

  it("puts a dash where the clinic has no address", () => {
    const params = reminderParams({
      patientName: "Maria",
      clinicName: "Clínica Teste",
      serviceName: "Corte",
      startsAt: new Date("2026-11-19T17:30:00Z"),
      timezone: ZONE,
    });
    expect(params[5]).toBe("-");
  });
});

describe("firstName", () => {
  it("takes the first word", () => {
    expect(firstName("Ana Paula")).toBe("Ana");
  });
});

describe("whatsappNumber", () => {
  it("drops the plus of an E.164 number", () => {
    expect(whatsappNumber("+5511987654321")).toBe("5511987654321");
  });

  it("refuses anything else", () => {
    expect(whatsappNumber("11987654321")).toBeNull();
    expect(whatsappNumber("+55 11 98765-4321")).toBeNull();
  });
});

describe("manualReminderText", () => {
  const base = {
    patientName: "Maria Fictícia",
    clinicName: "Clínica Teste",
    serviceName: "Limpeza de pele",
    timezone: ZONE,
    // Wednesday 18/11/2026, 10h in Brasília.
    now: new Date("2026-11-18T13:00:00Z"),
  };

  it("says amanhã, with the address and the clinic's map link", () => {
    expect(
      manualReminderText({
        ...base,
        startsAt: new Date("2026-11-19T17:30:00Z"),
        address: "Rua Fictícia, 100 - Centro",
        mapsUrl: "https://maps.app.goo.gl/exemplo",
      }),
    ).toBe(
      [
        "Olá, Maria! 😊",
        "Passando aqui para lembrar do seu horário amanhã, quinta-feira (19/11), às 14:30 — Limpeza de pele, na Clínica Teste.",
        "",
        "📍 Rua Fictícia, 100 - Centro",
        "🗺️ Como chegar: https://maps.app.goo.gl/exemplo",
        "",
        "Se não puder vir, é só avisar por aqui. Até lá! 💜",
      ].join("\n"),
    );
  });

  it("searches the address on Google Maps without a map link", () => {
    expect(
      manualReminderText({
        ...base,
        startsAt: new Date("2026-11-19T17:30:00Z"),
        address: "Rua Fictícia, 100",
      }),
    ).toContain(
      "🗺️ Como chegar: https://www.google.com/maps/search/?api=1&query=Rua%20Fict%C3%ADcia%2C%20100",
    );
  });

  it("leaves the place out without an address", () => {
    const text = manualReminderText({
      ...base,
      startsAt: new Date("2026-11-19T17:30:00Z"),
    });
    expect(text).not.toContain("📍");
    expect(text).not.toContain("Como chegar");
  });

  it("says hoje for the same day and the date further ahead", () => {
    expect(
      manualReminderText({
        ...base,
        startsAt: new Date("2026-11-18T20:00:00Z"),
      }),
    ).toContain("seu horário hoje, quarta-feira (18/11), às 17:00");
    expect(
      manualReminderText({
        ...base,
        startsAt: new Date("2026-11-21T12:00:00Z"),
      }),
    ).toContain("seu horário do dia 21/11 (sábado), às 09:00");
  });

  it("counts days in the clinic's zone, late at night", () => {
    // 22h30 on the 18th in Brasília (already the 19th in UTC).
    expect(
      manualReminderText({
        ...base,
        now: new Date("2026-11-19T01:30:00Z"),
        startsAt: new Date("2026-11-19T12:00:00Z"),
      }),
    ).toContain("amanhã");
  });
});

describe("whatsappLink", () => {
  it("opens the conversation with the text encoded", () => {
    expect(whatsappLink("+5511900000001", "Olá, Maria! 14:30 (pele)")).toBe(
      "https://api.whatsapp.com/send?phone=5511900000001&text=Ol%C3%A1%2C%20Maria!%2014%3A30%20(pele)",
    );
  });

  it("keeps emoji (wa.me would turn them into U+FFFD)", () => {
    expect(whatsappLink("+5511900000001", "Até lá! 💜")).toContain(
      "%F0%9F%92%9C",
    );
  });

  it("is null for a number out of E.164", () => {
    expect(whatsappLink("11900000001", "Olá")).toBeNull();
  });
});

describe("the automatic reminder with opt-in", () => {
  const contact = {
    clinicName: "Clínica Teste",
    address: "Rua Fictícia, 100",
    mapsUrl: "https://maps.app.goo.gl/exemplo",
    clinicPhone: "+5547900000001",
  };

  it("sends the address, map and contact only after the 1", () => {
    expect(confirmedText(contact)).toBe(
      [
        "Perfeito, confirmado! ✅ Te esperamos.",
        "",
        "📍 Rua Fictícia, 100",
        "🗺️ Como chegar: https://maps.app.goo.gl/exemplo",
        "",
        "Qualquer coisa, fale com a Clínica Teste: https://wa.me/5547900000001",
      ].join("\n"),
    );
    expect(declinedText({ ...contact, clinicPhone: null })).toContain(
      "entre em contato com a clínica",
    );
  });

  it("reads the activation code and the short answers", () => {
    expect(
      optInCodeFrom("Oi! Quero receber os lembretes ✅ Código: K7P2Q9"),
    ).toBe("K7P2Q9");
    expect(optInCodeFrom("oi, tudo bem?")).toBeNull();
    expect(replyChoice(" 1 ")).toBe("confirmed");
    expect(replyChoice("Sim!")).toBe("confirmed");
    expect(replyChoice("2")).toBe("declined");
    expect(replyChoice("1 hora depois?")).toBeNull();
  });
});

describe("returnText", () => {
  it("calls her by nickname or first name and never names the procedure", () => {
    const text = returnText({
      patientName: "Maria da Silva",
      nickname: null,
      clinicName: " Clínica Exemplo ",
      bookingUrl: "https://zemana.com.br/clinica-exemplo/marcar",
    });
    expect(text).toBe(
      "Oi, Maria! Tudo bem? Já está na hora do seu retorno aqui na Clínica Exemplo. Quer marcar? É só escolher o horário por aqui: https://zemana.com.br/clinica-exemplo/marcar",
    );
    expect(
      returnText({
        patientName: "Maria da Silva",
        nickname: "Mari",
        clinicName: "Clínica Exemplo",
        bookingUrl: "https://x.example.test",
      }),
    ).toMatch(/^Oi, Mari!/);
  });
});

describe("anamnesisLinkText", () => {
  it("uses only the first name and the clinic's", () => {
    expect(
      anamnesisLinkText({
        patientName: "Maria da Silva",
        clinicName: "Clínica Exemplo",
        url: "https://zemana.com.br/exemplo/ficha#abc",
      }),
    ).toBe(
      "Olá, Maria! Para agilizar sua consulta na Clínica Exemplo, preencha sua ficha por este link: https://zemana.com.br/exemplo/ficha#abc\n\nO link é só seu e vale por 7 dias.",
    );
  });
});
