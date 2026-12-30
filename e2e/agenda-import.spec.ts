import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { DateTime } from "luxon";

import { signInToPanel } from "./helpers";
import { TEST_ADMIN_AGENDA_IMPORT } from "./test-account";

// "Importar agenda do celular": a fictitious calendar file with 5 events (one
// without a service, two that clash, one all-day, one ready) goes through
// review, import and undo, in a clinic that starts with no appointments.
test.describe.configure({ mode: "serial" });

let context: BrowserContext;
let page: Page;

// The fixture's {{DIA}} becomes a day two days ahead, so it never goes stale.
async function calendarFile() {
  const day = DateTime.now()
    .setZone("America/Sao_Paulo")
    .plus({ days: 2 })
    .toFormat("yyyyMMdd");
  const text = await readFile(
    path.join(process.cwd(), "e2e", "fixtures", "agenda-import.ics"),
    "utf8",
  );
  return {
    name: "agenda.ics",
    mimeType: "text/calendar",
    buffer: Buffer.from(text.replaceAll("{{DIA}}", day)),
  };
}

async function readFileStep() {
  await page.getByRole("radio", { name: /Enviar um arquivo \.ics/ }).click();
  await page
    .getByLabel("Arquivo da agenda")
    .setInputFiles(await calendarFile());
  await page.getByRole("button", { name: "Ler minha agenda" }).click();
}

test.describe("importar agenda do celular", () => {
  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext();
    page = await context.newPage();
    await signInToPanel(page, TEST_ADMIN_AGENDA_IMPORT);
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("imports a calendar file, fixes a row and undoes it", async () => {
    await page.goto("/admin/agenda");
    await page.getByRole("button", { name: /^Opções da agenda/ }).click();
    await expect(
      page.getByRole("menuitem", { name: "Importar do celular" }),
    ).toHaveAttribute("href", "/admin/agenda/importar");
    await page.keyboard.press("Escape");
    await page
      .getByRole("link", { name: "Importar agenda do celular" })
      .click();
    await expect(page).toHaveURL(/\/admin\/agenda\/importar$/);
    await readFileStep();

    await expect(
      page.getByRole("tab", { name: /Precisa de você/ }),
    ).toContainText("3");
    await page.getByRole("button", { name: "Corrigir Joana" }).click();
    await page.getByLabel("Serviço").selectOption({
      label: "Design de sobrancelha",
    });
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText(/Choca com Joana/).first()).toBeVisible();
    await page.getByRole("button", { name: "Deixar a Bia de fora" }).click();

    await page.getByRole("button", { name: /Importar 2/ }).click();
    await expect(
      page.getByRole("heading", { name: /2 atendimentos na sua agenda/ }),
    ).toBeVisible();
    // Screen 5 (desktop): both imported events show with the "novo" ring.
    const imported = page.locator(".fc-event.fc-imported");
    await expect(imported).toHaveCount(2);
    await expect(imported.filter({ hasText: "Carla" })).toBeVisible();
    await expect(imported.filter({ hasText: "Joana" })).toBeVisible();

    await page.getByRole("button", { name: "Desfazer importação" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Desfazer importação" })
      .click();
    await expect(page.getByText("2 atendimentos saíram")).toBeVisible();
  });

  test("shows where to find the Google link when the page link is pasted", async () => {
    await page.goto("/admin/agenda/importar");
    const field = page.getByLabel("Link da sua agenda");
    await field.fill("https://p57-caldav.icloud.com/published/2/abc");
    await expect(
      page.getByText("Link do iCloud reconhecido. Pode ler."),
    ).toBeVisible();
    await field.fill("https://calendar.google.com/calendar/u/0/r");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(
      page.getByText(
        "Esse é o link da tela do Google Agenda, não o da agenda.",
      ),
    ).toBeVisible();
    await expect(
      page.getByText(/Endereço secreto no formato iCal/),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Ler minha agenda" }),
    ).toBeDisabled();
    await page
      .getByRole("button", { name: "Prefiro enviar o arquivo" })
      .click();
    await expect(page.getByLabel("Arquivo da agenda")).toBeAttached();
  });

  test("works on a phone-sized screen with the bottom action bar", async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/admin/agenda/importar");
    await readFileStep();
    const importButton = page.getByRole("button", { name: /Importar 2/ });
    await expect(importButton).toBeVisible();
    await expect(page.getByText("3 precisam de você")).toBeVisible();
    // The bar sits above the panel's bottom menu (64px).
    const box = await importButton.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(812 - 64);
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(375);
    await page.setViewportSize({ width: 1280, height: 800 });
  });
});
