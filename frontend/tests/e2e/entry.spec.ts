import { expect, test } from "@playwright/test";

const SBML = `<?xml version="1.0" encoding="UTF-8"?>
<sbml xmlns="http://www.sbml.org/sbml/level3/version1/core" level="3" version="1">
  <model id="m"/>
</sbml>`;

test("an example loads and runs from a query parameter", async ({ page }) => {
  await page.goto("/?example=e_coli_core");

  await expect(page.getByText("e_coli_core.xml")).toBeVisible();
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();

  await expect(page.getByRole("tab", { name: "Flux variability" })).toBeVisible({
    timeout: 120000,
  });
  await page.getByRole("tab", { name: "Flux variability" }).click();
  await expect(page.locator("[data-count]")).toHaveText("95 rows");
});

test("a cold load of a deep link routes home", async ({ page }) => {
  await page.goto("/#/run");
  await expect(
    page.getByRole("heading", { name: "Curate a constraint based model" }),
  ).toBeVisible();
  expect(page.url()).toMatch(/#\/$/);
});

test("a url that is not https is refused", async ({ page }) => {
  await page.goto("/?url=http%3A%2F%2Fexample.org%2Fm.xml");
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("https");
});

test("an archive upload is refused with an explanation", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "model.omex",
    mimeType: "application/zip",
    buffer: Buffer.from("PK\u0003\u0004"),
  });
  await expect(page.getByRole("alert")).toContainText(/archive/i);
});

test("a file that is not a model is refused with an explanation", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hello"),
  });
  await expect(page.getByRole("alert")).toContainText("notes.txt");
});

test("an uploaded model reaches the run", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "tiny.xml",
    mimeType: "application/xml",
    buffer: Buffer.from(SBML),
  });
  await expect(page.getByText("tiny.xml")).toBeVisible();
});
