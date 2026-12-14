import { expect, test } from "@playwright/test";

const SBML = `<?xml version="1.0" encoding="UTF-8"?>
<sbml xmlns="http://www.sbml.org/sbml/level3/version1/core" level="3" version="1">
  <model id="m"/>
</sbml>`;

for (const width of [320, 390, 768]) {
  test(`the header fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.getByTestId("header-docs")).toHaveAccessibleName("Documentation");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const theme = page.locator("[data-theme]").last();
    await expect(theme).toBeInViewport();
  });
}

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

test("a shared link rejects an oversized Content-Length before opening the model", async ({
  page,
}) => {
  const url = "https://example.org/large.xml";
  await page.route(url, (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*", "Content-Length": "67108865" },
      body: SBML,
    }),
  );
  await page.goto(`/?url=${encodeURIComponent(url)}`);
  await expect(page.getByRole("alert")).toContainText("64 MiB");
});

test("a shared link opens directly without sending the referring page", async ({ page }) => {
  const url = "https://example.org/shared.xml";
  await page.route(url, (route) =>
    route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, body: SBML }),
  );
  const request = page.waitForRequest(url);
  await page.goto(`/?url=${encodeURIComponent(url)}`);
  await expect(page.getByText("shared.xml", { exact: true })).toBeVisible();
  expect(await (await request).headerValue("referer")).toBeNull();
});
