import { expect, test } from "@playwright/test";

test("the app installs from Zemana pages, never from a clinic's page", async ({
  page,
}) => {
  const manifest = page.locator('link[rel="manifest"]');
  for (const path of ["/entrar", "/admin/entrar"]) {
    await page.goto(path);
    await expect(manifest).toHaveAttribute("href", "/manifest.webmanifest");
  }
  await page.goto("/grais");
  await expect(manifest).toHaveCount(0);

  const response = await page.request.get("/manifest.webmanifest");
  const { start_url, icons } = await response.json();
  expect(start_url).toBe("/admin");
  for (const icon of icons) {
    expect((await page.request.get(icon.src)).ok()).toBe(true);
  }
});
