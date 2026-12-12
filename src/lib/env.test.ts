import { describe, expect, it } from "vitest";

import { parseServerEnv } from "./env";

const valid = {
  NODE_ENV: "production",
  DATABASE_URL_AUTH: "postgres://app_auth:a@db.example.com:5432/app",
  DATABASE_URL_PANEL: "postgres://app_panel:b@db.example.com:5432/app",
  DATABASE_URL_CLIENT: "postgres://app_client:c@db.example.com:5432/app",
  DATABASE_URL_PLATFORM: "postgres://app_platform:d@db.example.com:5432/app",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "https://clinica.example.com",
  MAILERSEND_API_KEY: "mlsn.chave_ficticia",
  EMAIL_FROM: "Zemana <nao-responda@example.com>",
};

describe("parseServerEnv", () => {
  it("accepts a complete configuration and applies defaults", () => {
    expect(parseServerEnv(valid)).toEqual({
      ...valid,
      LOG_LEVEL: "info",
      GEOCODING: "on",
      EMAIL_OUTBOX_DIR: ".emails",
      ASAAS_BASE_URL: "https://api-sandbox.asaas.com/v3",
      WHATSAPP_TEMPLATE: "lembrete_horario_v2",
      WHATSAPP_TEMPLATE_LANGUAGE: "pt_BR",
      WHATSAPP_GRAPH_VERSION: "v23.0",
      WHATSAPP_OUTBOX_DIR: ".whatsapp",
    });
  });

  it("lists every missing variable without echoing values", () => {
    expect(() =>
      parseServerEnv({ BETTER_AUTH_SECRET: "curto-demais" }),
    ).toThrowError(
      /DATABASE_URL_AUTH[\s\S]*BETTER_AUTH_SECRET[\s\S]*BETTER_AUTH_URL/,
    );

    try {
      parseServerEnv({ ...valid, BETTER_AUTH_SECRET: "curto-demais" });
    } catch (error) {
      expect(String(error)).not.toContain("curto-demais");
    }
  });

  it("rejects the placeholder secret", () => {
    expect(() =>
      parseServerEnv({
        ...valid,
        BETTER_AUTH_SECRET: "troque-por-um-segredo-gerado-1234567890",
      }),
    ).toThrowError(/BETTER_AUTH_SECRET/);
  });

  it("requires https in production, except on localhost", () => {
    expect(() =>
      parseServerEnv({
        ...valid,
        BETTER_AUTH_URL: "http://clinica.example.com",
      }),
    ).toThrowError(/BETTER_AUTH_URL/);
    expect(
      parseServerEnv({ ...valid, BETTER_AUTH_URL: "http://localhost:3000" })
        .BETTER_AUTH_URL,
    ).toBe("http://localhost:3000");
  });

  it("requires a connection URL for each database role", () => {
    const withoutPanel: Record<string, string> = { ...valid };
    delete withoutPanel.DATABASE_URL_PANEL;
    expect(() => parseServerEnv(withoutPanel)).toThrowError(
      /DATABASE_URL_PANEL: não definida/,
    );
    expect(() =>
      parseServerEnv({ ...valid, DATABASE_URL_CLIENT: "http://x/app" }),
    ).toThrowError(/DATABASE_URL_CLIENT/);
  });

  it("rejects a database URL that is not PostgreSQL", () => {
    expect(() =>
      parseServerEnv({
        ...valid,
        DATABASE_URL_AUTH: "mysql://db.example.com/app",
      }),
    ).toThrowError(/DATABASE_URL_AUTH/);
  });

  // The app never connects as the owner of the tables.
  it("neither needs nor keeps the owner DATABASE_URL", () => {
    expect(() => parseServerEnv(valid)).not.toThrow();
    const parsed = parseServerEnv({
      ...valid,
      DATABASE_URL: "postgres://owner:segredo@db.example.com:5432/app",
    });
    expect(parsed).not.toHaveProperty("DATABASE_URL");
  });
});

const TOKEN = "token-ficticio-do-webhook-asaas-0123456789";

describe("parseServerEnv Asaas", () => {
  it("keeps the webhook token and no longer knows a root API key", () => {
    const parsed = parseServerEnv({
      ...valid,
      ASAAS_WEBHOOK_TOKEN: TOKEN,
      ASAAS_BASE_URL: "https://api.asaas.com/v3",
    });
    expect(parsed.ASAAS_WEBHOOK_TOKEN).toBe(TOKEN);
    expect(parsed).not.toHaveProperty("ASAAS_API_KEY");
  });

  it("refuses a webhook token shorter than 32 characters", () => {
    expect(() =>
      parseServerEnv({ ...valid, ASAAS_WEBHOOK_TOKEN: "t" }),
    ).toThrowError(/ASAAS_WEBHOOK_TOKEN: deve ter ao menos 32/);
  });

  it("requires ASAAS_BASE_URL in production when the token is set", () => {
    expect(() =>
      parseServerEnv({ ...valid, ASAAS_WEBHOOK_TOKEN: TOKEN }),
    ).toThrowError(/ASAAS_BASE_URL/);
    expect(
      parseServerEnv({
        ...valid,
        NODE_ENV: "development",
        ASAAS_WEBHOOK_TOKEN: TOKEN,
      }).ASAAS_BASE_URL,
    ).toBe("https://api-sandbox.asaas.com/v3");
  });

  describe("Zemana billing (all or nothing)", () => {
    const billing = {
      ZEMANA_ASAAS_API_KEY: "k".repeat(10),
      ZEMANA_ASAAS_WEBHOOK_TOKEN: "w".repeat(32),
      ZEMANA_BILLING_SECRET: "s".repeat(32),
      ASAAS_BASE_URL: "https://api.asaas.com/v3",
    };

    it("accepts none or all three", () => {
      expect(() => parseServerEnv(valid)).not.toThrow();
      expect(() => parseServerEnv({ ...valid, ...billing })).not.toThrow();
    });

    it("refuses when only some are set", () => {
      expect(() =>
        parseServerEnv({
          ...valid,
          ZEMANA_BILLING_SECRET: billing.ZEMANA_BILLING_SECRET,
        }),
      ).toThrowError(/ZEMANA_ASAAS_API_KEY/);
    });

    it("refuses short secrets", () => {
      expect(() =>
        parseServerEnv({
          ...valid,
          ...billing,
          ZEMANA_BILLING_SECRET: "curto",
        }),
      ).toThrowError(/ZEMANA_BILLING_SECRET: deve ter ao menos 32/);
      expect(() =>
        parseServerEnv({
          ...valid,
          ...billing,
          ZEMANA_ASAAS_WEBHOOK_TOKEN: "curto",
        }),
      ).toThrowError(/ZEMANA_ASAAS_WEBHOOK_TOKEN: deve ter ao menos 32/);
    });

    it("requires ASAAS_BASE_URL in production when set", () => {
      const noUrl: Partial<typeof billing> = { ...billing };
      delete noUrl.ASAAS_BASE_URL;
      expect(() => parseServerEnv({ ...valid, ...noUrl })).toThrowError(
        /ASAAS_BASE_URL/,
      );
    });
  });
});
