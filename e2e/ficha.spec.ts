import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { Client } from "pg";

import { E2E_DATABASE_URL } from "../playwright.config";

import { clearRateLimits, signInToPanel } from "./helpers";
import {
  FICHA_CLINIC_SLUG,
  TEST_ADMIN_FICHA,
  TEST_ROOT_ANAMNESIS,
} from "./test-account";

// The anamnesis by link: the clinic sends it, the patient answers on her phone
// and the clinic reviews. Fictitious patients in a clinic of its own.
test.describe.configure({ mode: "serial" });

const PATIENT_ID = "00000000-0000-4000-8000-0000000f0001";
const NO_BIRTH_ID = "00000000-0000-4000-8000-0000000f0002";
const APPOINTMENT_ID = "00000000-0000-4000-8000-0000000f0003";
const SERVICE_ID = "00000000-0000-4000-8000-0000000f0004";
const PATIENT_NAME = "Paciente Ficha Sobrenome";
const FICHA_PATH = `/${FICHA_CLINIC_SLUG}/ficha`;
const GONE = "Este link não está mais disponível. Peça outro à clínica.";
const PHONE = { width: 360, height: 800 };

let context: BrowserContext;
let page: Page;

async function sql(text: string, values: unknown[] = []) {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}

// The link from the WhatsApp message, on the test server.
async function linkFrom(target: Page): Promise<string> {
  const href = await target
    .getByRole("link", { name: "Abrir WhatsApp" })
    .getAttribute("href");
  expect(href).toContain("https://api.whatsapp.com/send?phone=5511900000601");
  const text = new URL(href!).searchParams.get("text")!;
  expect(text).toMatch(/^Olá, Paciente! /);
  expect(text).not.toContain("Sobrenome");
  const code = text.match(/\/ficha#([A-Za-z0-9_-]{43})\s/)![1]!;
  return `${FICHA_PATH}#${code}`;
}

async function sendLink(): Promise<string> {
  await page.goto(`/admin/pacientes/${PATIENT_ID}`);
  await page.getByRole("button", { name: "Enviar para a paciente" }).click();
  await page.getByRole("menuitem", { name: "Anamnese facial" }).click();
  await expect(
    page.getByRole("link", { name: "Abrir WhatsApp" }),
  ).toBeVisible();
  return linkFrom(page);
}

async function openFicha(browser: Browser, link: string) {
  await clearRateLimits();
  const phone = await browser.newContext({ viewport: PHONE });
  const tab = await phone.newPage();
  await tab.goto(link);
  await tab.getByLabel("Data de nascimento").fill("1990-05-10");
  await tab.getByRole("button", { name: "Continuar" }).click();
  await expect(tab.getByText("Parte 1 de 3")).toBeVisible();
  return { phone, tab };
}

const pregnant = (tab: Page) =>
  tab.getByRole("group", { name: "Está grávida ou amamentando?" });

test.beforeAll(async ({ browser }) => {
  await sql(
    `INSERT INTO patients (id, clinic_id, name, name_normalized, phone, birth_date)
     SELECT v.id::uuid, c.id, v.name, lower(v.name), v.phone, v.birth::date
     FROM clinics c, (VALUES ($2, $3, '+5511900000601', '1990-05-10'),
       ($4, 'Sem Nascimento', '+5511900000602', NULL)) AS v(id, name, phone, birth)
     WHERE c.slug = $1 ON CONFLICT DO NOTHING`,
    [FICHA_CLINIC_SLUG, PATIENT_ID, PATIENT_NAME, NO_BIRTH_ID],
  );
  context = await browser.newContext();
  page = await context.newPage();
  await signInToPanel(page, TEST_ADMIN_FICHA);
});

test.afterAll(async () => {
  await context.close();
});

test("sends, cancels and refuses without the birth date", async () => {
  await page.goto(`/admin/pacientes/${NO_BIRTH_ID}`);
  await page.getByRole("button", { name: "Enviar para a paciente" }).click();
  await page.getByRole("menuitem", { name: "Anamnese facial" }).click();
  await expect(
    page.getByText("Preencha a data de nascimento antes de enviar a ficha."),
  ).toBeVisible();

  await page.goto(`/admin/pacientes/${PATIENT_ID}`);
  await page.getByRole("button", { name: "Nova anamnese" }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(4);
  await page.keyboard.press("Escape");

  await sendLink();
  const list = page.getByRole("list", { name: "Anamneses" });
  await list.getByRole("link").first().click();
  await expect(page.getByText(/Link ativo até \d{2}\/\d{2}/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir WhatsApp" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "Salvar" })).toHaveCount(0);
  await page.getByRole("button", { name: "Cancelar envio" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Cancelar envio" })
    .click();
  await expect(page.getByText("Em andamento", { exact: true })).toBeVisible();
  // Draft of the clinic: out of the way of the next tests.
  await page.getByRole("button", { name: "Excluir anamnese" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Excluir" })
    .click();
  await expect(page.getByText("Nenhuma anamnese ainda.")).toBeVisible();
});

let usedLink = "";

test("preenche no celular, envia, e a clínica vê Para revisar e o alerta", async ({
  browser,
}) => {
  usedLink = await sendLink();
  const { phone, tab } = await openFicha(browser, usedLink);
  try {
    await expect(tab).toHaveURL(new RegExp(`${FICHA_PATH}$`));
    await expect(tab.locator("body")).not.toContainText("Sobrenome");
    await expect(tab).toHaveTitle(/^Ficha \| /);
    await expect(tab.getByRole("heading", { level: 1 })).toBeFocused();

    await pregnant(tab).getByLabel("Sim").check();
    await tab.getByRole("button", { name: "Continuar" }).click();
    await expect(tab.getByText("Parte 2 de 3")).toBeVisible();
    await expect(tab.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(tab).toHaveURL(new RegExp(`${FICHA_PATH}$`));

    // Reloading keeps what was saved.
    await tab.reload();
    await expect(tab.getByText("Parte 1 de 3")).toBeVisible();
    await expect(pregnant(tab).getByLabel("Sim")).toBeChecked();
    await tab.getByRole("button", { name: "Continuar" }).click();

    // Network down: the text stays and she may try again.
    await tab
      .getByLabel("O que incomoda na sua pele?")
      .fill("Manchas fictícias");
    await phone.setOffline(true);
    await tab.getByRole("button", { name: "Continuar" }).click();
    await expect(
      tab.getByText("Não salvou. Confira a internet e tente de novo."),
    ).toBeVisible();
    await expect(tab.getByLabel("O que incomoda na sua pele?")).toHaveValue(
      "Manchas fictícias",
    );
    await phone.setOffline(false);
    await tab.getByRole("button", { name: "Continuar" }).click();
    await expect(tab.getByText("Parte 3 de 3")).toBeVisible();

    const stored = await tab.evaluate(() =>
      [localStorage, sessionStorage]
        .flatMap((storage) => Object.entries({ ...storage }).flat())
        .join("\n"),
    );
    expect(stored).not.toContain("fictícias");
    expect(stored).not.toContain(usedLink.split("#")[1]!);
    expect(
      await tab.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(PHONE.width);

    await tab.getByRole("button", { name: "Enviar" }).click();
    await expect(
      tab.getByRole("heading", {
        name: "Pronto! A clínica recebeu sua ficha.",
      }),
    ).toBeVisible();
    expect(
      (await phone.cookies()).find((cookie) => cookie.name === "ficha"),
    ).toBeUndefined();
  } finally {
    await phone.close();
  }

  await page.goto(`/admin/pacientes/${PATIENT_ID}`);
  const alert = page.getByRole("status").filter({
    hasText: "Paciente informou",
  });
  await expect(alert).toContainText("Está grávida ou amamentando?: Sim");
  await expect(alert).not.toContainText("Manchas");
  await expect(
    page.getByRole("list", { name: "Anamneses" }).getByText("Para revisar"),
  ).toBeVisible();

  // The same warning on the appointment.
  await sql(
    `WITH category AS (
       INSERT INTO service_categories (clinic_id, name, slug)
       SELECT id, 'Ficha (teste)', 'ficha-teste' FROM clinics WHERE slug = $1
       RETURNING id, clinic_id
     )
     INSERT INTO services (id, clinic_id, category_id, name, slug,
       duration_minutes, price_cents, price_display, is_active)
     SELECT $2::uuid, clinic_id, id, 'Limpeza (teste)', 'limpeza-ficha', 30,
       15000, 'fixed', true
     FROM category`,
    [FICHA_CLINIC_SLUG, SERVICE_ID],
  );
  await sql(
    `WITH slot AS (SELECT date_trunc('hour', now()) + interval '1 day' AS s)
     INSERT INTO appointments (id, clinic_id, patient_id, service_id, service_name,
       service_duration_minutes, starts_at, ends_at, occupied_from,
       occupied_until, status, source, confirmed_at)
     SELECT $2::uuid, c.id, $3::uuid, $4::uuid, 'Limpeza (teste)', 30,
       s, s + interval '30 minutes', s, s + interval '30 minutes',
       'confirmed', 'admin', now()
     FROM slot, clinics c WHERE c.slug = $1 ON CONFLICT DO NOTHING`,
    [FICHA_CLINIC_SLUG, APPOINTMENT_ID, PATIENT_ID, SERVICE_ID],
  );
  await page.goto(`/admin/agenda/${APPOINTMENT_ID}`);
  await expect(alert).toContainText("Está grávida ou amamentando?: Sim");
});

test("o link enviado e um link errado não abrem mais", async ({ browser }) => {
  await clearRateLimits();
  const phone = await browser.newContext({ viewport: PHONE });
  try {
    const tab = await phone.newPage();
    await tab.goto(usedLink);
    await tab.getByLabel("Data de nascimento").fill("1990-05-10");
    await tab.getByRole("button", { name: "Continuar" }).click();
    await expect(tab.getByRole("heading", { name: GONE })).toBeVisible();

    const response = await tab.goto(FICHA_PATH);
    await expect(
      tab.getByRole("heading", {
        name: "Abra de novo o link que a clínica enviou.",
      }),
    ).toBeVisible();
    const headers = response!.headers();
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(headers["referrer-policy"]).toBe("no-referrer");
  } finally {
    await phone.close();
  }
});

test("a data errada avisa e liga o erro ao campo", async ({ browser }) => {
  const link = await sendLink();
  await clearRateLimits();
  const phone = await browser.newContext({ viewport: PHONE });
  try {
    const tab = await phone.newPage();
    await tab.goto(link);
    await tab.getByLabel("Data de nascimento").fill("1991-01-01");
    await tab.getByRole("button", { name: "Continuar" }).click();
    await expect(tab.getByText("A data não confere.")).toBeVisible();
    await expect(tab.getByLabel("Data de nascimento")).toHaveAttribute(
      "aria-describedby",
      "birthDate-error",
    );
  } finally {
    await phone.close();
  }
});

test("a aba antiga não escreve na ficha nova, e voltar traz o que foi salvo", async ({
  browser,
}) => {
  const first = await sendLink();
  const second = await sendLink();
  const { phone, tab } = await openFicha(browser, first);
  try {
    await pregnant(tab).getByLabel("Sim").check();
    const other = await phone.newPage();
    await other.goto(second);
    await other.getByLabel("Data de nascimento").fill("1990-05-10");
    await other.getByRole("button", { name: "Continuar" }).click();
    await expect(other.getByText("Parte 1 de 3")).toBeVisible();

    // The old tab no longer owns the session: refused, and the new one stays.
    await tab.getByRole("button", { name: "Continuar" }).click();
    await expect(tab.getByRole("heading", { name: GONE })).toBeVisible();
    await expect(pregnant(other).getByLabel("Sim")).not.toBeChecked();
    await pregnant(other).getByLabel("Não").check();
    await other.getByRole("button", { name: "Continuar" }).click();
    await expect(other.getByText("Parte 2 de 3")).toBeVisible();

    // Leaving through the navigation and coming back by the browser.
    await other
      .getByRole("navigation", { name: "Navegação" })
      .getByRole("link", { name: "Início" })
      .click();
    await expect(other).toHaveURL(new RegExp(`/${FICHA_CLINIC_SLUG}$`));
    await other.goBack();
    await expect(other.getByText("Parte 1 de 3")).toBeVisible();
    await expect(pregnant(other).getByLabel("Não")).toBeChecked();
  } finally {
    await phone.close();
  }
});

test("a clínica revisa, conclui e nada mais muda; o root só lê", async ({
  browser,
}) => {
  await page.goto(`/admin/pacientes/${PATIENT_ID}`);
  await page
    .getByRole("list", { name: "Anamneses" })
    .getByRole("link")
    .filter({ hasText: "Para revisar" })
    .click();
  await expect(
    page.getByText(/A paciente respondeu em \d{2}\/\d{2} às \d{2}:\d{2}/),
  ).toBeVisible();
  const path = new URL(page.url()).pathname;
  const complaint = (target: Page) =>
    target.getByLabel("O que incomoda na sua pele?");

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
    await root.goto(path);
    await expect(root.getByText("Somente leitura")).toBeVisible();
    await expect(complaint(root)).not.toBeEditable();
    for (const name of ["Salvar", "Marcar como concluída", "Gerar PDF"]) {
      await expect(root.getByRole("button", { name })).toHaveCount(0);
    }
    const views = await sql(
      `SELECT 1 FROM audit_logs WHERE action = 'anamnesis.viewed'
       AND entity_id = $1`,
      [path.split("/").at(-1)],
    );
    expect(views.length).toBe(2);
    await root.goto(`/admin/pacientes/${PATIENT_ID}`);
    await expect(
      root.getByRole("heading", { name: "Anamneses" }),
    ).toBeVisible();
    await expect(
      root.getByRole("button", { name: "Enviar para a paciente" }),
    ).toHaveCount(0);
  } finally {
    await rootContext.close();
  }

  // Typed right before completing: saved first.
  await complaint(page).fill("Manchas, conferido pela clínica");
  await page.getByRole("button", { name: "Marcar como concluída" }).click();
  const sure = page.getByRole("alertdialog");
  await expect(sure).toContainText(
    "Depois de concluída, esta anamnese não pode ser alterada nem apagada.",
  );
  await sure.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByText("Concluída", { exact: true })).toBeVisible();
  for (const name of ["Salvar", "Reabrir", "Excluir anamnese"]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  }
  await page.reload();
  await expect(complaint(page)).toHaveValue("Manchas, conferido pela clínica");
  await expect(complaint(page)).not.toBeEditable();
});
