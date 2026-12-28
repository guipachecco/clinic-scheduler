// Gera public/landing/zemana-3d/*.webp com o Blender (Cycles).
// Uso: BLENDER=<blender.exe> node scripts/objetos-3d/renderizar.mjs [nomes]
// AMOSTRAS e TAMANHO baixam a qualidade para um teste rápido.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { chromium } from "@playwright/test";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const out =
  process.env.SAIDA ?? path.join(here, "../../public/landing/zemana-3d");
const tmp = mkdtempSync(path.join(tmpdir(), "zemana-3d-"));

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
const page = await browser.newPage({ deviceScaleFactor: 1.5 });
await page.goto(pathToFileURL(path.join(here, "texturas.html")).href);
for (const id of ["pagina", "tela", "mes", "hora", "nota"])
  await page
    .locator(`#${id}`)
    .screenshot({ path: path.join(tmp, `${id}.png`) });
await browser.close();

const names = process.argv.slice(2);
const { status, stdout, stderr } = spawnSync(
  process.env.BLENDER ?? "blender",
  // prettier-ignore
  ["-b", "--factory-startup", "--python-exit-code", "1", "-P", path.join(here, "cena.py"), "--",
    tmp, tmp, process.env.AMOSTRAS ?? "200", process.env.TAMANHO ?? "1000", ...names],
  { encoding: "utf8", maxBuffer: 1e8 },
);
const done = [...stdout.matchAll(/^PRONTO (\w+)/gm)].map((m) => m[1]);
for (const name of done)
  await sharp(path.join(tmp, `${name}.png`))
    .webp({ quality: 90, alphaQuality: 95 })
    .toFile(path.join(out, `${name}.webp`));
console.log("prontos:", done.join(", "));
if (status !== 0) {
  console.error(stderr.slice(-3000));
  process.exit(1);
}
