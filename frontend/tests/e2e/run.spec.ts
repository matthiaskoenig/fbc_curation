import { expect, test } from "@playwright/test";

/** Opens the example and starts its run, leaving the page on the run route. */
async function startRun(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/?example=e_coli_core");
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  await expect(page).toHaveURL(/#\/run/);
}

test("the main thread stays responsive during a run", async ({ page }) => {
  await page.goto("/?example=e_coli_core");

  // Installed before the run starts, so it is counting frames the whole time the workers
  // are busy. A run that blocked the main thread would leave this near zero.
  await page.evaluate(() => {
    (window as unknown as { frames_: number }).frames_ = 0;
    const tick = () => {
      (window as unknown as { frames_: number }).frames_ += 1;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  await expect(page.getByRole("tab", { name: "Flux variability" })).toBeVisible({
    timeout: 120000,
  });

  const frames = await page.evaluate(() => (window as unknown as { frames_: number }).frames_);
  expect(frames).toBeGreaterThanOrEqual(30);
});

test("cancel stops the run and leaves the page usable", async ({ page }) => {
  // iJR904 takes minutes in a browser, which is exactly what makes it the right model to
  // cancel: e_coli_core finishes before a click can land, so a test using it would assert
  // that cancel works without ever having cancelled anything.
  await page.goto("/?example=iJR904");
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  await expect(page).toHaveURL(/#\/run/);

  await page.locator("[data-cancel]").click();

  await expect(page.getByText(/cancelled, nothing was kept/i)).toBeVisible();
  await expect(page.getByRole("tab", { name: "Flux variability" })).toBeHidden();

  // The page is still usable afterwards: another model runs to completion.
  await page.getByRole("button", { name: "Open another model" }).click();
  await page.getByRole("button", { name: /E\. coli core 0\.7/ }).click();
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  await expect(page.getByRole("tab", { name: "Flux variability" })).toBeVisible({
    timeout: 120000,
  });
});

test("the content security policy raises no violation", async ({ page }) => {
  const violations: string[] = [];
  const errors: string[] = [];
  await page.addInitScript(() => {
    (window as unknown as { violations_: string[] }).violations_ = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { violations_: string[] }).violations_.push(
        `${event.violatedDirective}: ${event.blockedURI}`,
      );
    });
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await startRun(page);
  await expect(page.getByRole("tab", { name: "Flux variability" })).toBeVisible({
    timeout: 120000,
  });

  violations.push(
    ...(await page.evaluate(() => (window as unknown as { violations_: string[] }).violations_)),
  );
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("a finished table saves as TSV", async ({ page }) => {
  await page.goto("/?example=e_coli_core");
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  await expect(page.getByRole("tab", { name: "Flux variability" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByRole("tab", { name: "Flux variability" }).click();

  const download = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-download]").click(),
  ]).then(([event]) => event);

  expect(download.suggestedFilename()).toBe("e_coli_core_fva.tsv");
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString("utf8");
  // The header the engine's own column names make, and every row of the table.
  expect(text.split("\n")[0]).toBe("reaction\tflux\tstatus\tminimum\tmaximum");
  expect(text.trim().split("\n")).toHaveLength(96);
});

test("a table being computed shows a mark that actually moves", async ({ page }) => {
  // The stylesheet has to define the animation. A class name that compiles to nothing
  // leaves a static grey stub that says a table is running and then never moves.
  await page.goto("/?example=e_coli_core");
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  const mark = page.locator("[data-working] > span").first();
  await expect(mark).toBeVisible();
  await expect
    .poll(() => mark.evaluate((node) => getComputedStyle(node).animationName))
    .toBe("working");
});

test("a run in both arithmetics has one tab per table and a comparison", async ({ page }) => {
  await page.goto("/?example=e_coli_core");
  await page.locator('[data-arithmetic="both"]').check();
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();

  // Both arithmetics: eight tasks, and the bar says so while they run.
  await expect(page.locator("[data-progress]")).toHaveAttribute("aria-valuemax", "8");
  await expect(page.locator("[data-tab]")).toHaveCount(5, { timeout: 180_000 });

  // Four tables and the comparison, never eight tabs.
  await expect(page.locator("[data-tab]")).toHaveText([
    "Objective",
    "Flux variability",
    "Reaction deletion",
    "Gene deletion",
    "Comparison",
  ]);

  await page.getByRole("tab", { name: "Flux variability" }).click();
  await expect(page.locator("[data-arithmetic-pick]")).toBeVisible();
  await expect(page.locator('[data-pick="float"]')).toHaveAttribute("aria-pressed", "true");

  // The same tab, the other arithmetic, and the file it saves follows the choice.
  await page.locator('[data-pick="exact"]').click();
  await expect(page.locator('[data-pick="exact"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-download]")).toHaveAttribute(
    "data-download",
    "e_coli_core_fva_exact.tsv",
  );

  await page.getByRole("tab", { name: "Comparison" }).click();
  await expect(page.locator("[data-arithmetic-pick]")).toHaveCount(0);
  await expect(page.locator("[data-verdict]")).toContainText(/agree|differ/i);
});

test("a run in one arithmetic offers neither a choice nor a comparison", async ({ page }) => {
  await page.goto("/?example=e_coli_core");
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  await expect(page.locator("[data-tab]")).toHaveCount(4, { timeout: 180_000 });
  await expect(page.locator("[data-arithmetic-pick]")).toHaveCount(0);
  await expect(page.locator('[data-tab="comparison"]')).toHaveCount(0);
});
