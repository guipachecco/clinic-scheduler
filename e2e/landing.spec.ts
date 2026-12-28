import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { E2E_DATABASE_URL } from "../playwright.config";

import { clearRateLimits } from "./helpers";
import { TEST_ADMIN } from "./test-account";

// The Zemana landing page at /, on a 360 px phone.
test.use({ viewport: { width: 360, height: 800 } });

const WHATSAPP = /^https:\/\/wa\.me\/5547991037244\?text=/;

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

test("the dark theme darkens the page and swaps the screenshots", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "theme", value: "dark", url: baseURL! }]);
  await page.goto("/");
  await expect(page.locator("#como-funciona")).toHaveCSS(
    "background-color",
    "rgb(18, 10, 46)",
  );
  const shot = page.getByRole("tabpanel").getByRole("img").first();
  await expect(shot).toHaveAttribute("src", /escuro/);
});

test("nothing leads to the self-signup, on standby", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('a[href*="comecar"]')).toHaveCount(0);
});

test("the calls to action open the WhatsApp with a message", async ({
  page,
}) => {
  await page.goto("/");
  for (const name of [
    "Quero minha agenda pronta",
    "Quero resolver isso",
    "Começar pelo WhatsApp",
    "Falar no WhatsApp",
    "Quero o Ponto Final",
  ]) {
    const button = page.getByRole("link", { name }).first();
    await expect(button).toHaveAttribute("href", WHATSAPP);
    await expect(button).toHaveAttribute("target", "_blank");
    await expect(button).toHaveAttribute("rel", /noopener/);
  }
});

test("the calculator follows the visitor's numbers into the message", async ({
  page,
}) => {
  await page.goto("/");
  const total = page.getByTestId("loss-total");
  await expect(total).toHaveText("R$ 960");
  await page.getByLabel("Valor do seu atendimento").fill("200");
  await page.getByLabel("Horários perdidos por semana").fill("5");
  await expect(total).toHaveText("R$ 4.000");
  const href = await page
    .getByRole("link", { name: "Quero resolver isso" })
    .getAttribute("href");
  expect(new URL(href!).searchParams.get("text")).toContain("R$ 4.000 por mês");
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
      .getByRole("link", { name: "Entrar na conta" }),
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
  const section = page.getByRole("region", { name: "Primeiro mês grátis." });
  await expect(section.getByTestId("plan-card")).toHaveCount(3);
  await expect(section.getByText("R$ 44,90", { exact: true })).toBeVisible();
  await expect(section.getByText("R$ 149,90", { exact: true })).toBeVisible();
  await expect(section.getByText("R$ 69,90", { exact: true })).toBeVisible();
  const cta = section.getByRole("link", { name: "Quero o Ponto Final" });
  await expect(cta).toHaveAttribute("href", /plano%20Ponto%20Final/);
});

test("inside tabs switch the screenshot", async ({ page }) => {
  await page.goto("/");
  const section = page.getByRole("region", {
    name: "O dia inteiro numa tela.",
  });
  const tabs = section.getByRole("tab");
  await expect(tabs).toHaveText([
    "Agenda",
    "Financeiro",
    "Sua página",
    "A cliente marcando",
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
  const section = page.getByRole("region", {
    name: "O dia inteiro numa tela.",
  });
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
    "Tudo numa agenda só",
    "Lembrete um dia antes",
    "Sinal por Pix na hora de marcar",
    "Caixa com entrada e saída",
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
  // The booking scenes render in the server HTML.
  for (const text of [
    "A cliente escolhe o horário",
    "Cai na sua agenda",
    "O lembrete sai sozinho",
  ]) {
    const scene = page.getByRole("heading", { level: 3, name: text });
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
    /Planos a partir de R\$ \d+,\d{2} por mês, com o 1º mês grátis/,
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

test("rodapé tem marca, links e dados legais", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(
    footer.getByRole("link", { name: "Falar no WhatsApp" }),
  ).toHaveAttribute("href", WHATSAPP);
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
  await expect(footer.getByText("Central de ajuda")).toHaveCount(0);
});

test("the dot of the hero turns the clock back to the other ending", async ({
  page,
}) => {
  await page.goto("/");
  const story = page.getByTestId("two-endings");
  await expect(story).toContainText("17:00 ficou vazio");
  await page.getByRole("button", { name: "E se fosse com a Zemana?" }).click();
  await expect(story).toHaveAttribute("data-phase", "won");
  await expect(story).toContainText("17:00 é da cliente nova");
  await expect(
    page.getByText(/marca manicure às 17:00 sozinha/),
  ).toBeAttached();
  await page.getByRole("button", { name: "Ver como é hoje" }).click();
  await expect(story).toHaveAttribute("data-phase", "lost");
});
test("the dot of the footer tidies the mess, and back", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  const mess = footer.getByTestId("footer-mess");
  await mess.scrollIntoViewIfNeeded();
  await expect(mess).toHaveAttribute("data-state", "mess");
  await footer.getByRole("button", { name: "Pôr ponto final nisso" }).click();
  await expect(mess).toHaveAttribute("data-state", "tidy");
  await expect(
    footer.getByRole("heading", { name: "Sua agenda com a Zemana." }),
  ).toBeVisible();
  await expect(
    footer.getByRole("link", { name: "Quero a minha assim" }),
  ).toHaveAttribute("href", WHATSAPP);
  await footer.getByTestId("footer-dot").click();
  await expect(mess).toHaveAttribute("data-state", "mess");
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
