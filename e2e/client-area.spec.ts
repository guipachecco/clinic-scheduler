import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { Client } from "pg";

import { E2E_DATABASE_URL } from "../playwright.config";

import { CLIENT_AREA } from "./client-area-fixtures";
import { clearRateLimits, signInToPanel, waitForEmailLink } from "./helpers";
import { TEST_ADMIN, TEST_ADMIN_CLIENT_AREA } from "./test-account";

// The client area of a clinic link (/<slug>): signup, e-mail confirmation,
// password reset, online booking and her appointments. The clinics are
// seeded by e2e/global-setup.ts (e2e/client-area-fixtures.ts). Every person
// and e-mail here is fictitious.
test.describe.configure({ mode: "serial" });

const A = CLIENT_AREA.a;
const B = CLIENT_AREA.b;

const CLIENT = {
  name: "Cliente Online de Teste",
  phone: "(11) 98888-0001",
  email: "cliente-online@example.test",
  password: "senha-da-cliente-bem-longa",
};
const NEW_PASSWORD = "outra-senha-da-cliente-bem-longa";

const UNVERIFIED = {
  name: "Cliente Sem Confirmar",
  phone: "(11) 98888-0002",
  email: "cliente-sem-confirmar@example.test",
  password: "senha-sem-confirmar-bem-longa",
};

// The signed-in client used by the later tests (after her password reset,
// which ends her other sessions).
let clientContext: BrowserContext;
let client: Page;
let appointmentId: string;

async function query<T extends object>(sql: string, params: unknown[] = []) {
  const db = new Client({ connectionString: E2E_DATABASE_URL });
  await db.connect();
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.end();
  }
}

async function signUp(page: Page, person: typeof CLIENT) {
  await page.goto(`/${A.slug}/entrar`);
  await page.getByRole("link", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(new RegExp(`/${A.slug}/cadastro`));
  await page.getByLabel("Nome").fill(person.name);
  // Typed as bare digits, it is formatted as she types.
  const phone = page.getByLabel("Celular (WhatsApp)");
  await phone.pressSequentially(person.phone.replace(/\D/g, ""));
  await expect(phone).toHaveValue(person.phone);
  await page.getByLabel("E-mail").fill(person.email);
  await page.getByLabel("Senha", { exact: true }).fill(person.password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(new RegExp(`/${A.slug}/marcar$`));
}

async function signIn(page: Page, slug: string, password: string) {
  await page.goto(`/${slug}/entrar`);
  await page.getByLabel("E-mail").fill(CLIENT.email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

function noSidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );
}

test.describe("client area", () => {
  test.beforeAll(async () => {
    await clearRateLimits();
  });

  test.afterAll(async () => {
    await clientContext?.close();
  });

  test("sign up, confirm e-mail, book a slot that shows in the owner's agenda", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(`/${A.slug}`);
    await expect(page.getByText(A.displayName).first()).toBeVisible();
    await signUp(page, CLIENT);
    await expect(
      page.getByRole("heading", { name: "Confirme seu e-mail" }),
    ).toBeVisible();

    const link = await waitForEmailLink(
      CLIENT.email,
      `/${A.slug}/confirmar-email?token=`,
    );
    await page.goto(link);
    await expect(
      page.getByRole("heading", { name: "E-mail confirmado" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Marcar horário" }).click();
    await expect(page).toHaveURL(new RegExp(`/${A.slug}/marcar$`));

    await page.getByRole("button", { name: A.service }).click();
    await page
      .getByRole("group", { name: "Dias" })
      .getByRole("button", { disabled: false })
      .first()
      .click();
    const time = page
      .getByRole("group", { name: "Horários livres" })
      .getByRole("button")
      .first();
    const chosen = (await time.textContent())!.trim();
    await time.click();
    // The sheet summarises the booking before she confirms.
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(A.service)).toBeVisible();
    await expect(sheet.getByText(`${chosen} – `)).toBeVisible();
    await expect(sheet.getByText(/R\$\s*150,00/)).toBeVisible();
    await expect(sheet.getByLabel(/observa/i)).toHaveCount(0);
    // The WhatsApp reminder is not optional: she only picks how long before.
    await expect(sheet.getByRole("checkbox")).toHaveCount(0);
    await sheet.getByLabel(/lembrar pelo WhatsApp/).selectOption("180");
    await sheet.getByRole("button", { name: "Confirmar agendamento" }).click();

    await expect(
      page.getByRole("heading", { name: "Horário marcado" }),
    ).toBeVisible();
    await expect(page.getByText(A.service)).toBeVisible();
    await expect(page.getByText(chosen)).toBeVisible();
    await expect(page.getByText(A.address)).toBeVisible();
    await expect(page.getByText(A.preparation)).toBeVisible();

    const [row] = await query<{
      id: string;
      status: string;
      source: string;
      whatsapp_reminder: boolean;
      reminder_lead_minutes: number;
    }>(
      `SELECT a.id, a.status, a.source, a.whatsapp_reminder,
              a.reminder_lead_minutes
       FROM appointments a
       JOIN clinics c ON c.id = a.clinic_id WHERE c.slug = $1`,
      [A.slug],
    );
    expect(row).toMatchObject({
      status: "confirmed",
      source: "online",
      whatsapp_reminder: true,
      reminder_lead_minutes: 180,
    });
    appointmentId = row!.id;

    const ownerContext = await browser.newContext();
    const owner = await ownerContext.newPage();
    await signInToPanel(owner, TEST_ADMIN_CLIENT_AREA);
    await owner.goto(`/admin/agenda/${appointmentId}`);
    await expect(owner.getByText("Origem: Online")).toBeVisible();
    await expect(owner.getByText(`Serviço: ${A.service}`)).toBeVisible();
    await expect(owner.getByRole("link", { name: CLIENT.name })).toBeVisible();
    await ownerContext.close();
    await context.close();
  });

  test("unconfirmed client sees Confirme seu e-mail and cannot book", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signUp(page, UNVERIFIED);

    await expect(
      page.getByRole("heading", { name: "Confirme seu e-mail" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: A.service })).toHaveCount(0);
    await waitForEmailLink(UNVERIFIED.email, "/confirmar-email?token=");

    await page.getByRole("button", { name: "Reenviar e-mail" }).click();
    await expect(page.getByText("Enviamos um novo link")).toBeVisible();
    await waitForEmailLink(UNVERIFIED.email, "/confirmar-email?token=", 2);

    // No appointment was created for her.
    const rows = await query(
      `SELECT a.id FROM appointments a JOIN patients p ON p.id = a.patient_id
       JOIN users u ON u.id = p.user_id WHERE u.email = $1`,
      [UNVERIFIED.email],
    );
    expect(rows).toEqual([]);
    await context.close();
  });

  test("forgot password e-mail resets the password", async ({ browser }) => {
    clientContext = await browser.newContext();
    client = await clientContext.newPage();

    await client.goto(`/${A.slug}/entrar`);
    await client.getByRole("link", { name: "Esqueci minha senha" }).click();
    await expect(client).toHaveURL(new RegExp(`/${A.slug}/esqueci-senha$`));
    await client.getByLabel("E-mail").fill(CLIENT.email);
    await client.getByRole("button", { name: "Enviar link" }).click();
    await expect(
      client.getByText("Se existir uma conta com esse e-mail"),
    ).toBeVisible();

    const link = await waitForEmailLink(
      CLIENT.email,
      `/${A.slug}/nova-senha?token=`,
    );
    await client.goto(link);
    await client.getByLabel("Nova senha", { exact: true }).fill(NEW_PASSWORD);
    await client.getByLabel("Repita a nova senha").fill(NEW_PASSWORD);
    await client.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(client.getByText("Senha alterada")).toBeVisible();

    // The old password no longer works; the new one does.
    await signIn(client, A.slug, CLIENT.password);
    await expect(client.getByText("E-mail ou senha incorretos.")).toBeVisible();
    await signIn(client, A.slug, NEW_PASSWORD);
    await expect(client).toHaveURL(new RegExp(`/${A.slug}/marcar$`));
    await expect(client.getByRole("button", { name: A.service })).toBeVisible();
  });

  test("a preselected service opens straight on the days", async () => {
    const [service] = await query<{ id: string }>(
      `SELECT s.id FROM services s JOIN clinics c ON c.id = s.clinic_id
       WHERE c.slug = $1`,
      [A.slug],
    );
    await client.goto(`/${A.slug}/marcar?servico=${service!.id}`);
    await expect(client.getByRole("group", { name: "Dias" })).toBeVisible();
    await expect(client.getByText(A.service)).toBeVisible();
    await expect(client.getByRole("button", { name: A.service })).toHaveCount(
      0,
    );
  });

  test("a signed-out visitor keeps the chosen service through sign-in", async ({
    browser,
  }) => {
    const [service] = await query<{ id: string }>(
      `SELECT s.id FROM services s JOIN clinics c ON c.id = s.clinic_id
       WHERE c.slug = $1`,
      [A.slug],
    );
    const context = await browser.newContext();
    const page = await context.newPage();
    // The link the Agendar button of a service points to.
    await page.goto(`/${A.slug}/marcar?servico=${service!.id}`);
    await expect(page).toHaveURL(/\/entrar\?next=/);
    await page.getByLabel("E-mail").fill(CLIENT.email);
    await page.getByLabel("Senha", { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(
      new RegExp(`/${A.slug}/marcar\\?servico=${service!.id}$`),
    );
    await expect(page.getByRole("group", { name: "Dias" })).toBeVisible();
    await expect(page.getByRole("button", { name: A.service })).toHaveCount(0);
    await context.close();
  });

  test("a failed load of the days shows an error on the day step", async () => {
    await client.goto(`/${A.slug}/marcar`);
    // Fail the Server Action calls (POSTs carrying the next-action header).
    await client.route(`**/${A.slug}/marcar`, (route) =>
      route.request().method() === "POST" &&
      route.request().headers()["next-action"]
        ? route.fulfill({ status: 500, body: "boom" })
        : route.continue(),
    );
    await client.getByRole("button", { name: A.service }).click();
    await expect(
      client.getByText("Não foi possível carregar. Tente novamente."),
    ).toBeVisible();
    await client.unroute(`**/${A.slug}/marcar`);
  });

  test("an unknown service in the link shows the service list", async () => {
    await client.goto(
      `/${A.slug}/marcar?servico=00000000-0000-4000-8000-000000000000`,
    );
    await expect(client.getByRole("button", { name: A.service })).toBeVisible();
    await expect(client.getByRole("group", { name: "Dias" })).toHaveCount(0);
  });

  test("day strip dims days past the limit and the arrows cross a month", async () => {
    await client.goto(`/${A.slug}/marcar`);
    await client.getByRole("button", { name: A.service }).click();
    const days = client.getByRole("group", { name: "Dias" });
    await expect(days).toBeVisible();
    const month = client.getByTestId("strip-month");
    const previous = client.getByRole("button", { name: "Dias anteriores" });
    const next = client.getByRole("button", { name: "Próximos dias" });
    await expect(previous).toBeDisabled();

    // The clinic books 30 days ahead: paging to the end reaches dimmed days
    // and, unless today is the 1st, a different month.
    const months = new Set([(await month.textContent())!]);
    while (await next.isEnabled()) {
      await next.click();
      await expect(days).toHaveAttribute("aria-busy", "false");
      months.add((await month.textContent())!);
    }
    await expect(days.getByRole("button", { disabled: true })).not.toHaveCount(
      0,
    );
    if (new Date().getDate() !== 1) expect(months.size).toBeGreaterThan(1);
    await expect(previous).toBeEnabled();
  });

  test("period chips jump to their group of times", async () => {
    await client.goto(`/${A.slug}/marcar`);
    await client.getByRole("button", { name: A.service }).click();
    await client
      .getByRole("group", { name: "Dias" })
      .getByRole("button", { disabled: false })
      .last()
      .click();
    // A later day (today may be past its morning): 06:00-22:00 fills all three.
    for (const label of ["Manhã", "Tarde", "Noite"]) {
      await expect(
        client.getByRole("group", { name: new RegExp(`^${label}`) }),
      ).toBeVisible();
    }
    await client.getByRole("button", { name: "Noite", exact: true }).click();
    await expect(
      client.getByRole("group", { name: /^Noite/ }),
    ).toBeInViewport();
  });

  test("the sheet closes on Escape and on the close button", async () => {
    await client.goto(`/${A.slug}/marcar`);
    await client.getByRole("button", { name: A.service }).click();
    await client
      .getByRole("group", { name: "Dias" })
      .getByRole("button", { disabled: false })
      .first()
      .click();
    const slots = client.getByRole("group", { name: "Horários livres" });
    await slots.getByRole("button").first().click();
    const sheet = client.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await client.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);

    await slots.getByRole("button").first().click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Fechar" }).click();
    await expect(sheet).toHaveCount(0);
  });

  test("client of clinic A opening clinic B's link sees none of A's appointments", async () => {
    await client.goto(`/${B.slug}/meus-horarios`);
    await expect(client).toHaveURL(
      new RegExp(`/${B.slug}/cadastro\\?completar=1`),
    );
    await expect(
      client.getByRole("heading", { name: "Complete seu cadastro" }),
    ).toBeVisible();
    await expect(client.getByLabel("Nome")).toHaveValue(CLIENT.name);
    await client.getByLabel("Celular (WhatsApp)").fill(CLIENT.phone);
    await client.getByRole("button", { name: "Continuar" }).click();

    await expect(client).toHaveURL(new RegExp(`/${B.slug}/meus-horarios$`));
    await expect(client.getByText("Nenhum horário marcado.")).toBeVisible();
    await expect(client.getByText(A.service)).toHaveCount(0);
    await expect(client.getByText(B.displayName).first()).toBeVisible();

    await client.goto(`/${A.slug}/meus-horarios`);
    await expect(client.getByText(A.service)).toBeVisible();
  });

  test("client session cannot open /admin or /admin/foto/<id>", async () => {
    expect((await client.goto("/admin"))?.status()).toBe(403);
    await expect(
      client.getByRole("heading", {
        level: 1,
        name: "Essa porta é só da equipe",
      }),
    ).toBeVisible();

    await client.goto("/admin/agenda");
    await expect(
      client.getByRole("heading", {
        level: 1,
        name: "Essa porta é só da equipe",
      }),
    ).toBeVisible();

    // A real image of her clinic: never served to her (403 from requireAdmin).
    const [media] = await query<{ id: string }>(
      `INSERT INTO media (clinic_id, kind, mime_type, data, byte_size, width, height)
       SELECT id, 'photo', 'image/png', '\\x89504e47'::bytea, 4, 1, 1
       FROM clinics WHERE slug = $1 RETURNING id`,
      [A.slug],
    );
    try {
      // A Route Handler 403 has an empty body, which page.goto rejects.
      const response = await client.request.get(`/admin/foto/${media!.id}`);
      expect(response.status()).toBe(403);
      expect(response.headers()["content-type"] ?? "").not.toContain("image/");
    } finally {
      await query("DELETE FROM media WHERE id = $1", [media!.id]);
    }
  });

  test("sem login, Meus horários mostra o 401 e volta para a página", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const response = await page.goto(`/${A.slug}/meus-horarios`);
      expect(response?.status()).toBe(401);
      await expect(page.getByRole("link", { name: "Entrar" })).toHaveAttribute(
        "href",
        `/${A.slug}/entrar?next=${encodeURIComponent(`/${A.slug}/meus-horarios`)}`,
      );
    } finally {
      await context.close();
    }
  });

  test("dona da clínica numa página de cliente continua vendo 404", async ({
    page,
  }) => {
    await signInToPanel(page, TEST_ADMIN);
    const response = await page.goto(`/${A.slug}/meus-horarios`);
    expect(response?.status()).toBe(404);
    await expect(page.getByText("Página não encontrada")).toBeVisible();
  });

  test("my appointments has no cancel button", async () => {
    await client.goto(`/${A.slug}/meus-horarios`);
    await expect(
      client.getByRole("heading", { name: "Próximos horários" }),
    ).toBeVisible();
    await expect(client.getByText(A.service)).toBeVisible();
    await expect(
      client.getByText(`Para desmarcar ou mudar, fale com ${A.displayName}`),
    ).toBeVisible();
    await expect(
      client.getByRole("link", { name: /WhatsApp/ }),
    ).toHaveAttribute("href", `https://wa.me/${A.whatsapp.slice(1)}`);
    await expect(
      client.getByRole("button", { name: /desmarcar|cancelar|remarcar/i }),
    ).toHaveCount(0);
    await expect(
      client.getByRole("link", { name: /desmarcar|cancelar|remarcar/i }),
    ).toHaveCount(0);
  });

  test("a cancelled appointment shows under Desmarcados, not Próximos horários", async () => {
    // The owner cancels it.
    await query(
      `UPDATE appointments SET status = 'cancelled', cancelled_at = now(),
         cancelled_by = 'clinic', cancellation_reason = 'other'
       WHERE id = $1`,
      [appointmentId],
    );
    await client.goto(`/${A.slug}/meus-horarios`);
    const upcoming = client.getByRole("region", { name: "Próximos horários" });
    const cancelled = client.getByRole("region", { name: "Desmarcados" });
    await expect(cancelled.getByText(A.service)).toBeVisible();
    await expect(
      cancelled.getByText("Desmarcado", { exact: true }),
    ).toBeVisible();
    await expect(upcoming.getByText(A.service)).toHaveCount(0);
    await expect(upcoming.getByText("Nenhum horário marcado.")).toBeVisible();
  });

  test("no sideways scroll at 360 px", async () => {
    await client.setViewportSize({ width: 360, height: 740 });
    await client.goto(`/${A.slug}`);
    await expect(client.getByRole("tablist")).toBeVisible();
    expect(await noSidewaysScroll(client)).toBe(true);

    await client.goto(`/${A.slug}/marcar`);
    await client.getByRole("button", { name: A.service }).click();
    await expect(client.getByRole("group", { name: "Dias" })).toBeVisible();
    expect(await noSidewaysScroll(client)).toBe(true);

    await client
      .getByRole("group", { name: "Dias" })
      .getByRole("button", { disabled: false })
      .first()
      .click();
    await expect(
      client.getByRole("group", { name: "Horários livres" }),
    ).toBeVisible();
    expect(await noSidewaysScroll(client)).toBe(true);
  });

  test("dark theme shows the dark-background logo", async () => {
    const logo = () => client.locator('header img[alt="Zemana"]:visible');

    await client.goto(`/${A.slug}`);
    await expect(logo()).toHaveCount(1);
    expect(await logo().getAttribute("src")).not.toContain("fundo-escuro");

    await client.getByRole("button", { name: "Tema escuro" }).click();
    await client.reload();
    await expect(logo()).toHaveCount(1);
    expect(await logo().getAttribute("src")).toContain("fundo-escuro");
  });

  test("clinic link shows the bottom navigation", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`/${A.slug}`);
    const nav = page.getByRole("navigation", { name: "Navegação" });
    // On the phone the header carries no navigation.
    await expect(page.getByRole("banner").getByRole("navigation")).toHaveCount(
      0,
    );
    const links = [
      { name: "Início", href: `/${A.slug}` },
      { name: "Agendar", href: `/${A.slug}/marcar` },
      { name: "Meus horários", href: `/${A.slug}/meus-horarios` },
      { name: "Perfil", href: `/${A.slug}/entrar` },
    ];
    for (const { name, href } of links) {
      const link = nav.getByRole("link", { name });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
      // An icon, never an emoji.
      await expect(link.locator("svg")).toHaveCount(1);
    }
    expect(await noSidewaysScroll(page)).toBe(true);
  });

  test("wide screen moves the navigation to the header", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/${A.slug}/marcar`);
    // One navigation only (the bottom bar is hidden), inside the header.
    await expect(
      page.getByRole("navigation", { name: "Navegação" }),
    ).toHaveCount(1);
    const nav = page
      .getByRole("banner")
      .getByRole("navigation", { name: "Navegação" });
    await expect(nav).toBeVisible();
    for (const [name, href] of [
      ["Início", `/${A.slug}`],
      ["Agendar", `/${A.slug}/marcar`],
      ["Meus horários", `/${A.slug}/meus-horarios`],
      ["Perfil", `/${A.slug}/entrar`],
    ] as const) {
      await expect(nav.getByRole("link", { name })).toHaveAttribute(
        "href",
        href,
      );
    }
    // Signed out, /marcar sends her to sign in: Perfil (/entrar) is marked.
    await expect(nav.getByRole("link", { name: "Perfil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await nav.getByRole("link", { name: "Início" }).click();
    await expect(page).toHaveURL(new RegExp(`/${A.slug}$`));
    await expect(nav.getByRole("link", { name: "Início" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // The booking button rests at the bottom of the screen, fully in view.
    const book = page
      .getByRole("main")
      .getByRole("link", { name: "Marcar horário" });
    await expect(book).toBeInViewport({ ratio: 1 });
    expect(await noSidewaysScroll(page)).toBe(true);
  });

  test("profile shows her name and e-mail and the nav points to it", async () => {
    await client.goto(`/${A.slug}/perfil`);
    await expect(client.getByRole("heading", { name: "Perfil" })).toBeVisible();
    await expect(client.getByLabel("Nome")).toHaveValue(CLIENT.name);
    await expect(client.getByText(CLIENT.email)).toBeVisible();
    await expect(client.getByRole("button", { name: "Sair" })).toBeVisible();
    await expect(
      client
        .getByRole("navigation", { name: "Navegação" })
        .getByRole("link", { name: "Perfil" }),
    ).toHaveAttribute("href", `/${A.slug}/perfil`);
  });

  test("profile: photo, name and password", async ({ browser, request }) => {
    await client.goto(`/${A.slug}/perfil`);
    const file = client.getByLabel("Escolher foto");
    await file.setInputFiles({
      name: "nota.png",
      mimeType: "image/png",
      buffer: Buffer.from("isto não é uma imagem"),
    });
    await expect(
      client.getByText("Não foi possível ler essa imagem."),
    ).toBeVisible();

    await file.setInputFiles("public/app-icon-512.png");
    const photo = client.getByRole("img", { name: "Sua foto" });
    await expect(photo).toBeVisible();
    const src = (await photo.getAttribute("src"))!;
    const own = await client.request.get(src);
    expect(own.headers()["cache-control"]).toBe("private, max-age=3600");
    expect((await request.get(src)).status()).toBe(404);
    expect(await noSidewaysScroll(client)).toBe(true);

    // The owner sees it on the record and on the appointment.
    const panelContext = await browser.newContext();
    const panel = await panelContext.newPage();
    await signInToPanel(panel, TEST_ADMIN_CLIENT_AREA);
    const panelPhoto = panel.locator('img[src^="/admin/foto-cliente/"]');
    const [visit] = await query<{ id: string; patient_id: string }>(
      `SELECT a.id, a.patient_id FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN users u ON u.id = p.user_id
       JOIN clinics c ON c.id = a.clinic_id
       WHERE u.email = $1 AND c.slug = $2 LIMIT 1`,
      [CLIENT.email, A.slug],
    );
    for (const path of [
      "/admin/pacientes",
      `/admin/pacientes/${visit!.patient_id}`,
      `/admin/agenda/${visit!.id}`,
    ]) {
      await panel.goto(path);
      await expect(panelPhoto.first()).toBeVisible();
      await expect
        .poll(() =>
          panelPhoto
            .first()
            .evaluate((img) => (img as HTMLImageElement).naturalWidth),
        )
        .toBeGreaterThan(0);
    }
    await panelContext.close();

    await client.getByRole("button", { name: "Remover foto" }).click();
    await expect(photo).toHaveCount(0);

    const name = client.getByLabel("Nome");
    await name.fill("");
    await client.getByRole("button", { name: "Salvar nome" }).click();
    await expect(client.getByText("Informe o nome.")).toBeVisible();
    await name.fill("Cliente Nome Novo");
    await client.getByRole("button", { name: "Salvar nome" }).click();
    await expect(client.getByText("Nome salvo.")).toBeVisible();
    await client.reload();
    await expect(name).toHaveValue("Cliente Nome Novo");
    await name.fill(CLIENT.name);
    await client.getByRole("button", { name: "Salvar nome" }).click();
    await expect(client.getByText("Nome salvo.")).toBeVisible();

    // Back to the same password, so the later tests still sign in.
    const current = client.getByLabel("Senha atual");
    await current.fill("senha-errada-bem-longa");
    await client.getByLabel("Nova senha", { exact: true }).fill(NEW_PASSWORD);
    await client.getByLabel("Repita a nova senha").fill(NEW_PASSWORD);
    await client.getByRole("button", { name: "Trocar senha" }).click();
    await expect(client.getByText("Senha incorreta.")).toBeVisible();
    await current.fill(NEW_PASSWORD);
    await client.getByRole("button", { name: "Trocar senha" }).click();
    await expect(client.getByText("Senha alterada.")).toBeVisible();
    await client.reload();
    await expect(client.getByLabel("Nome")).toHaveValue(CLIENT.name);
  });

  test("owner photo route serves only an active clinic's photo", async ({
    request,
  }) => {
    const [media] = await query<{ id: string }>(
      `INSERT INTO media (clinic_id, kind, mime_type, data, byte_size, width, height)
       SELECT id, 'photo', 'image/png', '\\x89504e47'::bytea, 4, 1, 1
       FROM clinics WHERE slug = $1 RETURNING id`,
      [A.slug],
    );
    try {
      await query(
        "UPDATE clinics SET owner_photo_media_id = $1 WHERE slug = $2",
        [media!.id, A.slug],
      );
      const withPhoto = await request.get(`/${A.slug}/foto`);
      expect(withPhoto.status()).toBe(200);
      expect(withPhoto.headers()["content-type"]).toContain("image/");
      expect(withPhoto.headers()["cache-control"]).toBe("public, max-age=300");

      // Deactivated clinic: not served.
      await query("UPDATE clinics SET is_active = false WHERE slug = $1", [
        A.slug,
      ]);
      expect((await request.get(`/${A.slug}/foto`)).status()).toBe(404);
      await query("UPDATE clinics SET is_active = true WHERE slug = $1", [
        A.slug,
      ]);

      // A clinic without a photo.
      expect((await request.get(`/${B.slug}/foto`)).status()).toBe(404);
    } finally {
      await query("UPDATE clinics SET is_active = true WHERE slug = $1", [
        A.slug,
      ]);
      await query(
        "UPDATE clinics SET owner_photo_media_id = NULL WHERE slug = $1",
        [A.slug],
      );
      await query("DELETE FROM media WHERE id = $1", [media!.id]);
    }
  });

  test("a clinic without online booking shows its contacts; unknown and reserved links are not found", async ({
    page,
  }) => {
    const off = CLIENT_AREA.off;
    await page.goto(`/${off.slug}`);
    // Both the contacts and the page's fixed button lead to the WhatsApp.
    for (const name of ["WhatsApp", "Chamar no WhatsApp"]) {
      await expect(
        page.getByRole("link", { name, exact: true }),
      ).toHaveAttribute("href", `https://wa.me/${off.whatsapp.slice(1)}`);
    }
    await expect(page.getByRole("link", { name: "E-mail" })).toHaveAttribute(
      "href",
      `mailto:${off.email}`,
    );
    await expect(
      page.getByRole("link", { name: "Marcar horário" }),
    ).toHaveCount(0);

    // Nor can a stranger sign up there: no form, only the contacts.
    await page.goto(`/${off.slug}/cadastro`);
    await expect(
      page.getByText("Agendamento online indisponível"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Criar conta" })).toHaveCount(
      0,
    );
    await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);

    await page.goto("/clinica-que-nao-existe");
    await expect(page.getByText("Página não encontrada")).toBeVisible();
    await page.goto("/marca");
    await expect(page.getByText("Página não encontrada")).toBeVisible();
    await page.goto(`/${off.slug}/nada-aqui`);
    await expect(page.getByText("Página não encontrada")).toBeVisible();

    // Deactivated clinic: not found.
    await query("UPDATE clinics SET is_active = false WHERE slug = $1", [
      B.slug,
    ]);
    try {
      await page.goto(`/${B.slug}`);
      await expect(page.getByText("Página não encontrada")).toBeVisible();
    } finally {
      await query("UPDATE clinics SET is_active = true WHERE slug = $1", [
        B.slug,
      ]);
    }
  });
});
