/**
 * Screenshots of the page as a visitor sees it, for the documentation.
 *
 * Run against a preview server, so the images are of the built page rather than of the dev
 * server's: `npm run build && npm run preview -- --port 4174` in one shell, then
 * `node scripts/screenshots.mjs ../docs/images/screenshots` in another.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const OUT = process.argv[2] ?? "../docs/images/screenshots";
const SITE = process.env.SITE ?? "http://localhost:4174/";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 2,
});
page.on("console", (message) => {
  if (message.type() === "error") console.log("CONSOLE ERROR:", message.text());
});
page.on("pageerror", (error) => console.log("PAGE ERROR:", error.message));

async function shot(name, full = false) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  console.log(`${name}.png`);
}

await page.goto(SITE, { waitUntil: "networkidle" });
await shot("home");
await shot("home-full", true);

await page.click('[data-theme="dark"]');
await page.waitForTimeout(200);
await shot("home-dark", true);
await page.click('[data-theme="light"]');
await page.waitForTimeout(200);

await page.click('[data-example="e_coli_core"]');
await page.waitForSelector("[data-opened]");
await shot("home-opened", true);

await page.click("[data-compute]");
await page.waitForTimeout(350);
await shot("running");

await page.waitForFunction(
  () => document.querySelectorAll('[data-state="done"]').length === 4,
  null,
  { timeout: 120_000 },
);
await shot("done");

for (const [tab, name] of [
  ["Flux variability", "table-fva"],
  ["Reaction deletion", "table-reaction-deletion"],
]) {
  await page.getByRole("tab", { name: tab }).click();
  await page.waitForTimeout(300);
  await shot(name);
}

await browser.close();
