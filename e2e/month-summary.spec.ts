import { expect, test } from "@playwright/test";
import { DateTime } from "luxon";
import { Client } from "pg";

import { E2E_DATABASE_URL } from "../playwright.config";

import { signInToPanel } from "./helpers";
import { TEST_ADMIN_FINANCE } from "./test-account";

// "Resumo do mês" (design 2026-12-11): a fictitious receipt of today shows in
// "De onde entrou", and the page never goes past the current month.

const CLINIC_ID = "00000000-0000-4000-8000-000000000100";
const RECEIPT_ID = "00000000-0000-4000-8000-0000000000d1";

async function sql(text: string, values: unknown[] = []) {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    await client.query(text, values);
  } finally {
    await client.end();
  }
}

const today = DateTime.now().setZone("America/Sao_Paulo");

test.describe("resumo do mês", () => {
  test.beforeAll(async () => {
    await sql(
      `INSERT INTO receipts (id, clinic_id, description, amount_cents,
         payment_method_id, received_on)
       VALUES ($1, $2, 'Resumo (teste)', 12345,
         (SELECT id FROM payment_methods WHERE clinic_id = $2 ORDER BY name LIMIT 1),
         $3)
       ON CONFLICT (id) DO NOTHING`,
      [RECEIPT_ID, CLINIC_ID, today.toISODate()],
    );
  });

  test.afterAll(async () => {
    await sql(`DELETE FROM receipts WHERE id = $1`, [RECEIPT_ID]);
  });

  test("mostra de onde entrou o dinheiro do mês", async ({ page }) => {
    await signInToPanel(page, TEST_ADMIN_FINANCE);
    await page.goto("/admin/financeiro");
    await page.getByRole("link", { name: "Ver resumo do mês" }).click();
    await expect(
      page.getByRole("heading", { name: "Resumo do mês" }),
    ).toBeVisible();
    await expect(page.getByText("Sobrou")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "De onde entrou" }),
    ).toBeVisible();
    await expect(page.getByText("Outros recebimentos")).toBeVisible();
    await expect(page.getByText("Mês em andamento")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Mês anterior" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Próximo mês" })).toHaveCount(
      0,
    );
  });

  test("não passa do mês atual", async ({ page }) => {
    await signInToPanel(page, TEST_ADMIN_FINANCE);
    const future = today.plus({ months: 3 }).toFormat("yyyy-MM");
    await page.goto(`/admin/financeiro/mes?mes=${future}`);
    await expect(page.getByText("Mês em andamento")).toBeVisible();
  });
});
