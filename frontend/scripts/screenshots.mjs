/**
 * Screenshots of the website, for the documentation.
 *
 * Run against a preview server, so the images show the built page rather than the dev
 * server's: `npm run build && npm run preview -- --port 4174 --strictPort` in one shell,
 * then `npm run screenshots` in another. The images are committed, so a change to the page
 * that changes what the documentation shows is a change the diff makes visible.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const OUT = process.argv[2] ?? "../docs/images/screenshots";
const SITE = process.env.SITE ?? "http://localhost:4174/";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1180, height: 820 },
  deviceScaleFactor: 2,
});
page.on("pageerror", (error) => {
  throw error;
});

/** One image, of the whole viewport or of a single element. */
async function shot(name, selector) {
  const target = selector === undefined ? page : page.locator(selector);
  await target.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`${name}.png`);
}

await page.goto(SITE, { waitUntil: "networkidle" });
await shot("website-home");
await shot("website-model", '[data-step="model"]');
await shot("website-settings", '[data-step="run"]');

await page.click('[data-example="e_coli_core"]');
await page.waitForSelector("[data-opened]");
await page.click("[data-compute]");

// The progress list, caught while the tables are still finishing.
await page.waitForTimeout(250);
await shot("website-steps", "section >> nth=0");

await page.waitForFunction(
  () => document.querySelectorAll('[data-state="done"]').length === 4,
  null,
  {
    timeout: 120_000,
  },
);

for (const [tab, name] of [
  ["Flux variability", "website-fva"],
  ["Reaction deletion", "website-reaction-deletion"],
]) {
  await page.getByRole("tab", { name: tab }).click();
  await page.waitForTimeout(300);
  await shot(name);
}

// A run in both arithmetics: one tab per table with the arithmetic beside them, and the
// comparison that holds the two against each other.
await page.goto(SITE, { waitUntil: "networkidle" });
await page.click('[data-example="e_coli_core"]');
await page.click('[data-arithmetic="both"]');
await page.click("[data-compute]");
await page.waitForFunction(
  () => document.querySelectorAll('[data-state="done"]').length === 8,
  null,
  { timeout: 300_000 },
);
await page.getByRole("tab", { name: "Flux variability" }).click();
await page.waitForTimeout(300);
await shot("website-arithmetic", "[data-tabs]");
await shot("website-archive", "[data-archive-download] >> xpath=ancestor::div[2]");

// The comparison the page is really for: a run held against the report an archive already
// carried. The reference archive ships with the Python package.
await page.goto(SITE, { waitUntil: "networkidle" });
await page
  .locator('input[type="file"]')
  .setInputFiles("../src/fbc_curation/resources/examples/frogs/e_coli_core_FROG.omex");
await page.click("[data-compute]");
await page.waitForSelector('[data-tab="comparison"]', { timeout: 300_000 });
await page.getByRole("tab", { name: "Comparison" }).click();
await page.waitForTimeout(300);
await shot("website-comparison", "[data-tabs]");

// Dark, so the documentation shows that the page has both.
await page.click('[data-theme="dark"]');
await page.waitForTimeout(250);
await shot("website-dark");

await browser.close();
