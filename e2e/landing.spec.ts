import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { E2E_DATABASE_URL } from "../playwright.config";

import { clearRateLimits } from "./helpers";
import { TEST_ADMIN } from "./test-account";

// The Zemana landing page at /, on a 360 px phone.
test.use({ viewport: { width: 360, height: 800 } });

const QUOTE_URL = `https://wa.me/5547991037244?text=${encodeURIComponent(
  "Oi! Vi o site da Zemana e quero falar com vocês.",
)}`;

// A fictitious client account, seeded straight into the e2e database.
const CLIENT = {
  name: "Cliente da Landing",
  email: "cliente@zemana-landing.example.test",
};

async function withDb<T>(run: (db: Client) => Promise<T>) {
  const db = new Client({ connectionString: E2E_DATABASE_URL });
  await db.connect();
  try {
    return await run(db);
  } finally {
    await db.end();
  }
}

async function removeClient(db: Client) {
  await db.query("DELETE FROM users WHERE email = $1", [CLIENT.email]);
}

test("landing replaces the placeholder", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Site em construção")).toHaveCount(0);
  await expect(page.locator("h1")).toBeVisible();
});

test("start buttons go to /comecar", async ({ page }) => {
  await page.goto("/");
  const start = page.getByRole("link", { name: "Começar por R$ 5" });
  expect(await start.count()).toBeGreaterThanOrEqual(2);
  for (const button of await start.all()) {
    await expect(button).toHaveAttribute("href", "/comecar");
    await expect(button).not.toHaveAttribute("target", "_blank");
  }
});

test("talk buttons open the WhatsApp with the message", async ({ page }) => {
  await page.goto("/");
  const buttons = page.getByRole("link", { name: "Falar com a gente" });
  expect(await buttons.count()).toBeGreaterThanOrEqual(2);
  for (const button of await buttons.all()) {
    await expect(button).toHaveAttribute("href", QUOTE_URL);
    await expect(button).toHaveAttribute("target", "_blank");
    await expect(button).toHaveAttribute("rel", /noopener/);
  }
});

test("header shows Entrar signed out and Suas clínicas for a signed-in client", async ({
  page,
}) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Entrar" })).toHaveAttribute(
    "href",
    "/entrar",
  );

  await clearRateLimits();
  await withDb(async (db) => {
    await removeClient(db);
    // Same password as the e2e admin: reuse its stored hash.
    const {
      rows: [admin],
    } = await db.query<{ password: string }>(
      `SELECT a.password FROM accounts a JOIN users u ON u.id = a.user_id
       WHERE u.email = $1`,
      [TEST_ADMIN.email],
    );
    const {
      rows: [user],
    } = await db.query<{ id: string }>(
      `INSERT INTO users (name, email, email_verified, role)
       VALUES ($1, $2, true, 'client') RETURNING id`,
      [CLIENT.name, CLIENT.email],
    );
    await db.query(
      `INSERT INTO accounts (user_id, account_id, provider_id, password)
       VALUES ($1::uuid, $1::text, 'credential', $2)`,
      [user!.id, admin!.password],
    );
  });

  try {
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(CLIENT.email);
    await page.getByLabel("Senha", { exact: true }).fill(TEST_ADMIN.password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/minhas-clinicas$/);

    await page.goto("/");
    await expect(
      header.getByRole("link", { name: "Suas clínicas" }),
    ).toHaveAttribute("href", "/minhas-clinicas");
    await expect(header.getByRole("link", { name: "Entrar" })).toHaveCount(0);
  } finally {
    await withDb(removeClient);
  }
});

test("footer links clients to /entrar", async ({ page }) => {
  await page.goto("/");
  await expect(
    page
      .getByRole("contentinfo")
      .getByRole("link", { name: "Entrar com Google" }),
  ).toHaveAttribute("href", "/entrar");
});

test("no horizontal scroll at 360 px", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test("pricing shows the three plans with the new prices and plan WhatsApp", async ({
  page,
}) => {
  await page.goto("/");
  const section = page.getByRole("region", { name: "Sem letra miúda." });
  await expect(section.getByTestId("plan-card")).toHaveCount(3);
  await expect(section.getByText("R$ 44,90", { exact: true })).toBeVisible();
  await expect(section.getByText("R$ 149,90", { exact: true })).toBeVisible();
  await expect(section.getByText("R$ 69,90", { exact: true })).toBeVisible();
  const cta = section.getByRole("link", { name: "Quero o Ponto Final" });
  await expect(cta).toHaveAttribute("href", "/comecar?plano=ponto-final");
  await expect(cta).not.toHaveAttribute("target", "_blank");
});

test("inside tabs switch the screenshot", async ({ page }) => {
  await page.goto("/");
  const section = page.getByRole("region", { name: "Olha só como fica." });
  const tabs = section.getByRole("tab");
  await expect(tabs).toHaveText([
    "Agenda",
    "Orçamento",
    "Sua página",
    "No celular",
  ]);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(section.getByRole("tabpanel")).toBeVisible();
  await expect(
    section.getByRole("tabpanel").getByRole("img").first(),
  ).toHaveAttribute("alt", /.+/);
  // Wraps around at both ends, and Home and End jump.
  await page.keyboard.press("End");
  await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Home");
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
});

test("inside gallery shows the first tab without JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  await page.goto("/");
  const section = page.getByRole("region", { name: "Olha só como fica." });
  await section.scrollIntoViewIfNeeded();
  const panel = section.getByRole("tabpanel");
  await expect(panel).toHaveCount(1);
  await expect(panel.getByRole("img")).toHaveCount(2);
  await context.close();
});

test("features promise only what exists", async ({ page }) => {
  await page.goto("/");
  const text = (await page.locator("body").innerText()).toLowerCase();
  for (const promise of [
    "lembrete automático",
    "pagamento online",
    "app store",
  ]) {
    expect(text).not.toContain(promise);
  }
});

test("reduced motion shows the page static and readable", async ({
  browser,
}) => {
  const context = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  // Every feature card is fully visible without scrolling animations.
  const cards = page.getByTestId("feature-card");
  await expect(cards).toHaveCount(4);
  for (const card of await cards.all()) {
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveCSS("opacity", "1");
  }
  await context.close();
});

test("reduced motion shows the plan cards with the price", async ({
  browser,
}) => {
  const context = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  await page.goto("/");
  const plans = page.getByTestId("plan-card");
  await expect(plans).toHaveCount(3);
  for (const card of await plans.all()) {
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveCSS("opacity", "1");
  }
  await expect(page.getByText("R$ 44,90", { exact: true })).toBeVisible();
  await context.close();
});

test("feature cards show without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  await page.goto("/");
  for (const title of [
    "Agendamento pelo link",
    "Agenda e fichas",
    "Financeiro",
    "Sua página",
  ]) {
    const heading = page.getByRole("heading", { level: 3, name: title });
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeVisible();
  }
  const cards = page.getByTestId("feature-card");
  await expect(cards).toHaveCount(4);
  for (const card of await cards.all()) {
    await expect(card).toHaveCSS("opacity", "1");
  }
  // The before/after story renders in the server HTML.
  for (const text of [
    "Antes: caderno e rasura",
    "Com a Zemana",
    "Cliente marcou pelo link",
  ]) {
    const scene = page.getByText(text, { exact: true });
    await scene.scrollIntoViewIfNeeded();
    await expect(scene).toBeVisible();
  }
  await context.close();
});

test("plan cards show with the price without JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  await page.goto("/");
  const plans = page.getByTestId("plan-card");
  await expect(plans).toHaveCount(3);
  for (const card of await plans.all()) {
    await expect(card).toHaveCSS("opacity", "1");
  }
  await expect(page.getByText("R$ 44,90", { exact: true })).toBeVisible();
  await context.close();
});

test("metadata names Zemana and shares the generated image", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle(
    "Zemana — agenda online pra quem atende com horário marcado",
  );
  await expect(page.locator("meta[name=description]")).toHaveAttribute(
    "content",
    /Planos a partir de R\$ \d+,\d{2} por mês, com o 1º mês por R\$ 5/,
  );
  const ogImage = await page
    .locator('meta[property="og:image"]')
    .first()
    .getAttribute("content");
  expect(ogImage).toContain("/opengraph-image");
  const response = await request.get(new URL(ogImage!).pathname);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
});

// The before/after story: paper calendar with problems, then the phone with
// the Zemana, each with its labels.
for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`story shows both scenes (${reducedMotion})`, async ({ browser }) => {
    const context = await browser.newContext({
      reducedMotion,
      viewport: { width: 360, height: 800 },
    });
    const page = await context.newPage();
    await page.goto("/");
    const story = page.getByTestId("scroll-story");
    for (const text of [
      "Antes: caderno e rasura",
      "Horário duplicado",
      "Com a Zemana",
      "Cliente marcou pelo link",
    ]) {
      const item = story.getByText(text, { exact: true });
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeVisible();
    }
    await expect(
      story.getByRole("img", { name: "Celular com a Zemana" }),
    ).toBeVisible();
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(360);
    await context.close();
  });
}

test("rodapé tem marca, links e dados legais", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(
    footer.getByRole("heading", {
      name: "Feito para quem atende com hora marcada",
    }),
  ).toBeVisible();
  await expect(
    footer.getByRole("link", { name: "Começar por R$ 5" }),
  ).toHaveAttribute("href", "/comecar");
  await expect(
    footer.getByRole("link", { name: "Buscar clínicas" }),
  ).toHaveAttribute("href", "/clinicas");
  await expect(
    footer.getByRole("link", { name: "Meus horários" }),
  ).toHaveAttribute("href", "/minhas-clinicas");
  await expect(
    footer.getByRole("link", { name: "@zemanagenda" }),
  ).toHaveAttribute("href", "https://instagram.com/zemanagenda");
  await expect(footer.getByText("CNPJ 70.329.136/0001-25")).toBeVisible();
  await expect(footer.getByRole("link", { name: "3dicons.co" })).toBeVisible();
  await expect(footer.getByText("Central de ajuda")).toHaveCount(0);
});
for (const path of ["/clinicas", "/privacidade", "/termos"]) {
  test(`rodapé novo em ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(
      page
        .getByRole("contentinfo")
        .getByRole("link", { name: "Buscar clínicas" }),
    ).toBeVisible();
  });
}
test("rodapé sem rolagem lateral em 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/privacidade");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
