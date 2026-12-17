import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { signInToPanel } from "./helpers";
import { TEST_ADMIN_PLAN_LIMITS } from "./test-account";

// What each Zemana plan opens in the panel, and moving between plans against
// the local Asaas stub.
test.describe.configure({ mode: "serial" });

let context: BrowserContext;
let page: Page;

const menu = () => page.getByRole("navigation", { name: "Menu principal" });
const confirmChange = async (plan: string) => {
  const name = `Mudar para o ${plan}`;
  await page.getByRole("button", { name, exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("01/03/2099");
  await dialog.getByRole("button", { name, exact: true }).click();
};

test.describe("limites por plano", () => {
  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext();
    page = await context.newPage();
    await signInToPanel(page, TEST_ADMIN_PLAN_LIMITS);
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("no Vírgula, o Financeiro aparece bloqueado e a rota não abre", async () => {
    await page.goto("/admin");
    await expect(
      menu().getByRole("link", { name: "Financeiro Plano Ponto", exact: true }),
    ).toHaveAttribute("href", "/admin/assinatura?plano=ponto#planos");
    expect((await page.goto("/admin/financeiro"))?.status()).toBe(404);
  });

  test("no celular, o bloqueio aparece escrito no Mais", async () => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/admin");
    await page
      .getByRole("navigation", { name: "Navegação do painel" })
      .getByRole("button", { name: "Mais" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Mais" });
    await dialog
      .getByRole("link", { name: /Financeiro\s*Plano Ponto$/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/assinatura\?plano=ponto#planos$/);
    await expect(page.getByRole("heading", { name: "Planos" })).toBeVisible();
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(375);
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test("subir para o Ponto libera o Financeiro, sem os orçamentos", async () => {
    await page.goto("/admin/assinatura");
    await confirmChange("Ponto");
    await expect(page.getByText("Pronto: você está no Ponto.")).toBeVisible();
    await menu().getByRole("link", { name: "Financeiro", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/financeiro$/);
    expect((await page.goto("/admin/financeiro/caixa"))?.status()).toBe(200);
    await expect(
      page.getByRole("link", {
        name: "Orçamentos e pacotes · Plano Ponto Final",
      }),
    ).toBeVisible();
    expect((await page.goto("/admin/financeiro/orcamentos"))?.status()).toBe(
      404,
    );
  });

  test("descer fica marcado para o vencimento, e dá para desistir", async () => {
    await page.goto("/admin/assinatura");
    await confirmChange("Vírgula");
    const scheduled = page.getByText(
      "Seu plano muda para Vírgula em 01/03/2099.",
    );
    await expect(scheduled).toBeVisible();
    expect((await page.goto("/admin/financeiro"))?.status()).toBe(200);
    await page.goto("/admin/assinatura");
    await page.getByRole("button", { name: "Continuar no Ponto" }).click();
    await expect(scheduled).toBeHidden();
  });
});
