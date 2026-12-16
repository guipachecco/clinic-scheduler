import { expect, test } from "@playwright/test";

import { E2E_ASAAS_STUB_PORT } from "../playwright.config";

import { clearRateLimits } from "./helpers";

// Self-signup (/comecar): form, R$ 5 Pix (fake Asaas on a local port), wait
// for payment, "Conta criada!", sign in. Every record is fictitious.
const EMAIL = "dona-cadastro@cadastro.example.test";
const PASSWORD = "senha-da-dona-cadastro-1";

test("cadastro pelo /comecar até entrar no painel", async ({ page }) => {
  await clearRateLimits();
  await page.goto("/comecar");
  // An empty step does not advance.
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Informe o nome do negócio.")).toBeVisible();
  await page.getByLabel("Nome do negócio").fill("Studio Cadastro Teste");
  await page.getByLabel("WhatsApp").fill("47991234567");
  await page.getByLabel("Endereço da página").fill("studio-cadastro-teste");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Seu nome").fill("Dona Cadastro");
  await page.getByLabel("CPF ou CNPJ").fill("529.982.247-25");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("E-mail").fill(EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.getByRole("radio", { name: /Ponto$/ }).check();
  await page.getByRole("button", { name: /Gerar Pix/ }).click();

  await expect(page).toHaveURL(/\/comecar\/pix\/[0-9a-f-]{36}$/);
  await expect(page.getByText(`vamos usar ${EMAIL}`)).toBeVisible();
  await expect(page.getByRole("img", { name: /QR code do Pix/ })).toBeVisible();
  await expect(page.getByLabel("Pix copia e cola")).toHaveValue(
    "00020126-pix-copia-e-cola-de-teste",
  );

  const paid = await fetch(`http://127.0.0.1:${E2E_ASAAS_STUB_PORT}/__pay`, {
    method: "POST",
  });
  expect(paid.ok).toBe(true);
  await expect(
    page.getByRole("heading", { name: "Conta criada!" }),
  ).toBeVisible({ timeout: 20_000 });

  await page.getByRole("link", { name: "Entrar no painel" }).click();
  await expect(page).toHaveURL(/\/admin\/entrar/);
  await page.getByLabel("E-mail").fill(EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/admin$/);
});
