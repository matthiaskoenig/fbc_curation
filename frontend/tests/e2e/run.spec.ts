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
