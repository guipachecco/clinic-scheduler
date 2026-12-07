import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { Client } from "pg";

import { E2E_DATABASE_URL } from "../playwright.config";

import { signInToPanel } from "./helpers";
import {
  FICHA_CLINIC_SLUG,
  TEST_ADMIN_FICHA,
  TEST_ROOT_ANAMNESIS,
} from "./test-account";

// The session notes ("Evolução") and the patient's timeline, in the clinic of
// the anamnesis by link suite (clinical module on). Fictitious patient,
// appointment and product.
test.describe.configure({ mode: "serial" });

const PATIENT_ID = "00000000-0000-4000-8000-0000000c0001";
const APPOINTMENT_ID = "00000000-0000-4000-8000-0000000c0002";
const SERVICE_ID = "00000000-0000-4000-8000-0000000c0003";
const PRODUCT_ID = "00000000-0000-4000-8000-0000000c0004";
const PROCEDURE = "Limpeza de pele com extração (teste)";
const NOTE_PATH =
  /\/admin\/pacientes\/[0-9a-f-]{36}\/evolucoes\/[0-9a-f-]{36}$/;

let context: BrowserContext;
let page: Page;
let notePath = "";

async function sql(text: string, values: unknown[] = []) {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}

test.beforeAll(async ({ browser }) => {
  await sql(
    `INSERT INTO patients (id, clinic_id, name, name_normalized, phone, birth_date)
     SELECT $2::uuid, id, 'Paciente Evolução Teste', 'paciente evolução teste',
       '+5511900000701', '1988-03-02'
     FROM clinics WHERE slug = $1`,
    [FICHA_CLINIC_SLUG, PATIENT_ID],
  );
  await sql(
    `WITH category AS (
       INSERT INTO service_categories (clinic_id, name, slug)
       SELECT id, 'Evolução (teste)', 'evolucao-teste' FROM clinics WHERE slug = $1
       RETURNING id, clinic_id
     )
     INSERT INTO services (id, clinic_id, category_id, name, slug,
       duration_minutes, price_cents, price_display, is_active)
     SELECT $2::uuid, clinic_id, id, 'Limpeza evolução (teste)',
       'limpeza-evolucao', 30, 15000, 'fixed', true
     FROM category`,
    [FICHA_CLINIC_SLUG, SERVICE_ID],
  );
  // Two days ago, already done.
  await sql(
    `WITH slot AS (SELECT date_trunc('hour', now()) - interval '2 days' AS s)
     INSERT INTO appointments (id, clinic_id, patient_id, service_id, service_name,
       service_duration_minutes, starts_at, ends_at, occupied_from,
       occupied_until, status, source, confirmed_at)
     SELECT $2::uuid, c.id, $3::uuid, $4::uuid, 'Limpeza evolução (teste)', 30,
       s, s + interval '30 minutes', s, s + interval '30 minutes',
       'completed', 'admin', now()
     FROM slot, clinics c WHERE c.slug = $1`,
    [FICHA_CLINIC_SLUG, APPOINTMENT_ID, PATIENT_ID, SERVICE_ID],
  );
  // A product used in the appointment.
  await sql(
    `WITH category AS (
       INSERT INTO product_categories (clinic_id, name, sort_order)
       SELECT id, 'Evolução produtos (teste)', 1 FROM clinics WHERE slug = $1
       RETURNING id, clinic_id
     )
     INSERT INTO products (id, clinic_id, category_id, name)
     SELECT $2::uuid, clinic_id, id, 'Ácido (teste)' FROM category`,
    [FICHA_CLINIC_SLUG, PRODUCT_ID],
  );
  await sql(
    `INSERT INTO stock_movements (clinic_id, product_id, kind, quantity, appointment_id)
     SELECT id, $2::uuid, 'entry'::stock_movement_kind, 5, NULL::uuid FROM clinics WHERE slug = $1
     UNION ALL
     SELECT id, $2::uuid, 'usage'::stock_movement_kind, -2, $3::uuid FROM clinics WHERE slug = $1`,
    [FICHA_CLINIC_SLUG, PRODUCT_ID, APPOINTMENT_ID],
  );
  context = await browser.newContext();
  page = await context.newPage();
  await signInToPanel(page, TEST_ADMIN_FICHA);
});

test.afterAll(async () => {
  await context.close();
});

test("clínica registra e conclui a evolução do atendimento", async () => {
  await page.goto(`/admin/agenda/${APPOINTMENT_ID}`);
  await page.getByRole("button", { name: "Registrar evolução" }).click();
  await expect(page).toHaveURL(NOTE_PATH);
  notePath = new URL(page.url()).pathname;
  await expect(page).toHaveTitle(/^Evolução/);

  await expect(page.getByLabel("Produto 1")).toHaveValue("Ácido (teste)");
  await expect(page.getByLabel("Quantidade")).toHaveValue("2");
  await page.getByLabel("Lote").fill("L-2026-77");
  await page.getByLabel("O que foi feito").fill(PROCEDURE);
  await page.getByLabel("Orientação").fill("Filtro solar (teste)");
  await page.getByRole("button", { name: "Concluir" }).click();
  const sure = page.getByRole("alertdialog");
  await expect(sure).toContainText("Correções viram adendo.");
  await sure.getByRole("button", { name: "Concluir" }).click();

  await expect(
    page.getByText(/Concluída em \d{2}\/\d{2}\/\d{4}/),
  ).toBeVisible();
  await expect(
    page.getByText("Registrado pela conta da clínica.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText(PROCEDURE)).toBeVisible();
  await expect(
    page.getByText(/Ácido \(teste\) · 2 un\. · lote L-2026-77/),
  ).toBeVisible();
  for (const name of ["Salvar rascunho", "Concluir", "Apagar rascunho"]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  }
  // The stock did not move.
  const [stock] = await sql(
    `SELECT count(*)::int AS n FROM stock_movements WHERE product_id = $1`,
    [PRODUCT_ID],
  );
  expect(stock!.n).toBe(2);

  await page.goto(`/admin/agenda/${APPOINTMENT_ID}`);
  await expect(
    page.getByRole("link", { name: "Abrir evolução" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Registrar evolução" }),
  ).toHaveCount(0);
});

test("correção vira adendo", async () => {
  await page.goto(notePath);
  await page
    .getByRole("textbox", { name: "Adicionar adendo" })
    .fill("Retorno antecipado para 7 dias (teste)");
  await page.getByRole("button", { name: "Adicionar adendo" }).click();
  await expect(
    page.getByText("Retorno antecipado para 7 dias (teste)"),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Adicionar adendo" }),
  ).toHaveValue("");
});

test("usar a última como base copia só o procedimento, a 360 px", async () => {
  await page.setViewportSize({ width: 360, height: 800 });
  try {
    await page.goto(`/admin/pacientes/${PATIENT_ID}`);
    await page.getByRole("button", { name: "Nova evolução avulsa" }).click();
    await expect(page).toHaveURL(NOTE_PATH);
    await expect(page.getByLabel("O que foi feito")).toHaveValue("");
    await page.getByRole("button", { name: "Usar a última como base" }).click();
    await expect(page.getByLabel("O que foi feito")).toHaveValue(PROCEDURE);
    await expect(page.getByLabel("Orientação")).toHaveValue("");
    await expect(page.getByLabel("Produto 1")).toHaveCount(0);
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(360);

    // A draft goes away.
    await page.getByRole("button", { name: "Apagar rascunho" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Apagar" })
      .click();
    await expect(page).toHaveURL(`/admin/pacientes/${PATIENT_ID}`);
  } finally {
    await page.setViewportSize({ width: 1280, height: 720 });
  }
});

test("linha do tempo filtra por tipo", async () => {
  await page.goto(`/admin/pacientes/${PATIENT_ID}`);
  const timeline = page.getByRole("region", { name: "Linha do tempo" });
  await expect(timeline.getByText("Limpeza evolução (teste)")).toBeVisible();
  await expect(
    timeline.getByRole("link", { name: /Evolução.*Concluída/ }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Filtrar a linha do tempo" })
    .getByRole("link", { name: "Evoluções" })
    .click();
  await expect(page).toHaveURL(/\?linha=evolucoes/);
  await expect(timeline.getByText("Limpeza evolução (teste)")).toHaveCount(0);
  await expect(timeline.locator("ol > li")).toHaveCount(1);
  // No clinical text in the timeline.
  await expect(timeline.getByText(PROCEDURE)).toHaveCount(0);
});

test("nada da evolução no navegador nem na URL", async () => {
  await page.goto(notePath);
  await expect(page.getByText(PROCEDURE)).toBeVisible();
  const stored = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
  }));
  expect(stored).toEqual({ local: 0, session: 0 });
  expect(await page.title()).not.toContain("Paciente Evolução");
  expect(page.url()).toMatch(NOTE_PATH);
});

test("root lê e não grava", async ({ browser }) => {
  const rootContext = await browser.newContext();
  try {
    const root = await rootContext.newPage();
    await signInToPanel(root, TEST_ROOT_ANAMNESIS, /\/admin\/clinicas$/);
    await root
      .getByRole("listitem")
      .filter({ hasText: "Clínica Ficha (teste)" })
      .getByRole("button", { name: "Abrir painel" })
      .click();
    await expect(root).toHaveURL(/\/admin$/);
    await root.goto(notePath);
    await expect(root.getByText(PROCEDURE)).toBeVisible();
    await expect(
      root.getByRole("button", { name: "Adicionar adendo" }),
    ).toHaveCount(0);
    await root.goto(`/admin/pacientes/${PATIENT_ID}`);
    await expect(
      root.getByRole("heading", { name: "Evoluções" }),
    ).toBeVisible();
    await expect(
      root.getByRole("button", { name: "Nova evolução avulsa" }),
    ).toHaveCount(0);
    const views = await sql(
      `SELECT changes FROM audit_logs WHERE action = 'clinical_note.viewed'
       AND entity_id = $1 AND changes ? 'root'`,
      [notePath.split("/").at(-1)],
    );
    expect(views.length).toBe(1);
  } finally {
    await rootContext.close();
  }
});
