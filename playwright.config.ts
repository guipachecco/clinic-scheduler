import { tmpdir } from "node:os";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

import { devRoleUrls, roleUrlEnv } from "./tests/helpers/roles";

const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;

// Database for the end-to-end tests. It is dropped and recreated on every
// run, so its name must end in "_test". In CI the workflow sets E2E_DATABASE_URL.
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  "postgres://clinic:clinic@localhost:5432/clinic_scheduler_e2e_test";

// Local fake of Zemana's Asaas account (e2e/asaas-stub.ts), started by the
// global setup.
export const E2E_ASAAS_STUB_PORT = 3199;

// E-mails the site sends during the tests (no MAILERSEND_API_KEY): the tests read
// the links from here.
export const E2E_EMAIL_OUTBOX_DIR = path.join(
  tmpdir(),
  "clinic-scheduler-e2e-emails",
);

// Values for automated tests only. Real secrets never go in the repository.
// No owner DATABASE_URL: the site runs (and builds) with the app roles only;
// global-setup migrates and seeds through E2E_DATABASE_URL.
export const E2E_SERVER_ENV = {
  ...roleUrlEnv(devRoleUrls(E2E_DATABASE_URL)),
  BETTER_AUTH_SECRET: "segredo-apenas-para-testes-e2e-0123456789abcdef",
  BETTER_AUTH_URL: BASE_URL,
  LOG_LEVEL: "warn",
  EMAIL_OUTBOX_DIR: E2E_EMAIL_OUTBOX_DIR,
  // Empty on purpose: a local .env.production.local (loaded by next build and
  // next start) must never make the tests send real e-mails.
  MAILERSEND_API_KEY: "",
  EMAIL_FROM: "",
  NEXT_TELEMETRY_DISABLED: "1",
  // Never OpenStreetMap from the tests.
  GEOCODING: "off",
  ZEMANA_SIGNUP: "on",
  // Zemana's own Asaas account, pointed at the local stub (fake values).
  ASAAS_BASE_URL: `http://127.0.0.1:${E2E_ASAAS_STUB_PORT}`,
  ZEMANA_ASAAS_API_KEY: "chave-falsa-asaas-apenas-para-testes-e2e",
  ZEMANA_ASAAS_WEBHOOK_TOKEN:
    "token-webhook-falso-apenas-para-testes-e2e-0123456789",
  ZEMANA_BILLING_SECRET:
    "segredo-cobranca-falso-apenas-para-testes-e2e-0123456789",
};

export default defineConfig({
  testDir: "./e2e",
  // The tests share one database and one admin account.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: BASE_URL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Optional: use an already installed Chromium instead of `playwright install`.
        launchOptions: {
          executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
        },
      },
    },
  ],
  // Runs the production build, the closest to what visitors get.
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 300_000,
    env: E2E_SERVER_ENV,
  },
});
