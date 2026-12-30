import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { E2E_DATABASE_URL } from "../playwright.config";

import { signInToPanel } from "./helpers";
import {
  RETURNS_CLINIC_SLUG,
  TEST_ADMIN_PATIENTS,
  TEST_ADMIN_RETURNS,
} from "./test-account";

// "Retornos" (entrega E): the list, the WhatsApp call that is recorded, the
// month's estimated recovered value and the "no contact" choice. Fictitious
// patients in a clinic of its own; WhatsApp itself is never opened.
test.describe.configure({ mode: "serial" });

const DUE_ID = "00000000-0000-4000-8000-0000000e0001";
const BACK_ID = "00000000-0000-4000-8000-0000000e0002";
const DUE_NAME = "Paciente Retorno Vencendo";

async function sql(text: string, values: unknown[] = []) {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}

test.beforeAll(async () => {
  const [clinic] = await sql(`SELECT id FROM clinics WHERE slug = $1`, [
    RETURNS_CLINIC_SLUG,
  ]);
  const clinicId = clinic.id as string;
  const [category] = await sql(
    `INSERT INTO service_categories (clinic_id, name, slug)
     VALUES ($1, 'Estética (retornos)', 'estetica-retornos') RETURNING id`,
    [clinicId],
  );
  const [withReturn] = await sql(
    `INSERT INTO services (clinic_id, category_id, name, slug, duration_minutes,
       price_cents, price_display, return_after_days)
     VALUES ($1, $2, 'Toxina Retorno', 'toxina-retorno', 60, 15000, 'fixed', 30)
     RETURNING id`,
    [clinicId, category.id],
  );
  const [plain] = await sql(
    `INSERT INTO services (clinic_id, category_id, name, slug, duration_minutes,
       price_cents, price_display)
     VALUES ($1, $2, 'Limpeza Retorno', 'limpeza-retorno', 60, 8000, 'fixed')
     RETURNING id`,
    [clinicId, category.id],
  );
  await sql(
    `INSERT INTO patients (id, clinic_id, name, name_normalized, phone, birth_date)
     VALUES ($2, $1, $3, lower($3), '+5511900000901', '1990-05-10'),
            ($4, $1, 'Paciente Que Voltou', 'paciente que voltou', '+5511900000902', NULL)`,
    [clinicId, DUE_ID, DUE_NAME, BACK_ID],
  );
  const insertVisit = `INSERT INTO appointments (clinic_id, patient_id, service_id,
      service_name, service_duration_minutes, starts_at, ends_at, occupied_from,
      occupied_until, status, source, created_at)
    VALUES ($1, $2, $3, $4, 60, $5, $5::timestamptz + interval '1 hour', $5,
      $5::timestamptz + interval '1 hour', 'completed', 'admin', $6)`;
  // Done 25 days ago: the return is due in 5 days.
  const done = new Date(Date.now() - 25 * 86_400_000);
  await sql(insertVisit, [
    clinicId,
    DUE_ID,
    withReturn.id,
    "Toxina Retorno",
    done,
    done,
  ]);
  // Called, booked two days later and done on the 1st of this month, 09:00.
  const [{ start }] = await sql(
    `SELECT (date_trunc('month', now() at time zone 'America/Sao_Paulo')
       + interval '9 hours') at time zone 'America/Sao_Paulo' AS start`,
  );
  const booked = new Date(start.getTime() - 2 * 86_400_000);
  await sql(insertVisit, [
    clinicId,
    BACK_ID,
    plain.id,
    "Limpeza Retorno",
    start,
    booked,
  ]);
  await sql(
    `INSERT INTO return_contacts (clinic_id, patient_id, contacted_at)
     VALUES ($1, $2, $3)`,
    [clinicId, BACK_ID, new Date(booked.getTime() - 86_400_000)],
  );
});

test("lists the return, calls her on WhatsApp and shows the value", async ({
  page,
}) => {
  // Never leave for the real WhatsApp.
  await page
    .context()
    .route("https://api.whatsapp.com/**", (route) => route.abort());
  await signInToPanel(page, TEST_ADMIN_RETURNS);
  await page.goto("/admin/pacientes");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await page.getByRole("menuitem", { name: "Retornos" }).click();
  await expect(page).toHaveURL(/\/admin\/pacientes\/retornos$/);

  await expect(
    page.getByRole("heading", {
      name: /^Valor recuperado em .+ \(estimado\)$/,
    }),
  ).toBeVisible();
  await expect(page.getByText("R$ 80,00")).toBeVisible();
  await expect(page.getByText("1 atendimento", { exact: true })).toBeVisible();

  const row = page.getByRole("listitem").filter({ hasText: DUE_NAME });
  await expect(row.getByText(/^Retorno em \d{2}\/\d{2}/)).toBeVisible();
  await expect(page.getByText("Paciente Que Voltou")).toHaveCount(0);

  const call = row.getByRole("link", {
    name: `Chamar ${DUE_NAME} no WhatsApp`,
  });
  const href = await call.getAttribute("href");
  expect(href).toContain("https://api.whatsapp.com/send?phone=5511900000901");
  const text = new URL(href!).searchParams.get("text")!;
  expect(text).toMatch(/^Oi, Paciente! /);
  expect(text).not.toContain("Toxina");

  const popup = page.waitForEvent("popup");
  await call.click();
  await (await popup).close();
  await expect(async () => {
    await page.reload();
    await expect(row.getByText(/^Contatada em \d{2}\/\d{2}$/)).toBeVisible({
      timeout: 1_000,
    });
  }).toPass();
});

test("no contact takes her out of the list", async ({ page }) => {
  await signInToPanel(page, TEST_ADMIN_RETURNS);
  await page.goto(`/admin/pacientes/${DUE_ID}/editar`);
  await page.getByLabel("Não quer receber contato de retorno").check();
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Alterações salvas.")).toBeVisible();

  await page.goto("/admin/pacientes/retornos");
  await expect(page.getByText(DUE_NAME)).toHaveCount(0);
  await expect(
    page.getByText("Nenhum retorno para chamar agora."),
  ).toBeVisible();
});

test("without the clinical module there is no Retornos", async ({ page }) => {
  await signInToPanel(page, TEST_ADMIN_PATIENTS);
  await page.goto("/admin/pacientes");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page.getByRole("menuitem", { name: "Sumidas" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Retornos" })).toHaveCount(0);
  const response = await page.goto("/admin/pacientes/retornos");
  expect(response?.status()).toBe(404);
});
