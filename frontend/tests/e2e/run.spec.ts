import { readFile } from "node:fs/promises";

import { unzipSync } from "fflate";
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

  // Cancel has to stop the tables too. A spinner still turning, or a mark still
  // travelling, says the analysis is going when it was torn down.
  await expect(page.locator('[data-state="running"]')).toHaveCount(0);
  await expect(page.locator("[data-working]")).toHaveCount(0);
  // Nothing was kept, so no table may still show a check and a row count.
  await expect(page.locator('[data-state="done"]')).toHaveCount(0);
  await expect(page.locator('[data-state="stopped"]')).toHaveCount(4);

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

test("the stylesheet defines the animation a table waiting on its first rows uses", async ({
  page,
}) => {
  // A class name that compiles to nothing leaves a static grey stub that says a table is
  // running and then never moves. The keyframes are asked for directly rather than caught
  // on screen: a table only wears this animation until its first piece lands, which on a
  // small model is too brief to observe, and a test that raced it would be flaky.
  await page.goto("/?example=e_coli_core");
  const defined = await page.evaluate(() =>
    [...document.styleSheets].some((sheet) => {
      try {
        return [...sheet.cssRules].some(
          (rule) => rule instanceof CSSKeyframesRule && rule.name === "working",
        );
      } catch {
        // A stylesheet from another origin cannot be read, and none of ours is.
        return false;
      }
    }),
  );
  expect(defined).toBe(true);
});

test("a table being computed shows how far into that table the run is", async ({ page }) => {
  // The engine is asked for each table in pieces, so the mark beside a running table is a
  // real fraction of that table rather than an animation standing in for a number.
  test.setTimeout(300000);
  await page.goto("/?example=iJR904");
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();

  const row = page.locator('[data-table="fva"]');
  await expect(row).toContainText(/of 1075/, { timeout: 120000 });
  await expect
    .poll(
      async () => {
        const text = (await row.textContent()) ?? "";
        return Number(/(\d+) of 1075/u.exec(text)?.[1] ?? 0);
      },
      { timeout: 120000 },
    )
    .toBeGreaterThan(0);
});

test("a run in both arithmetics has one tab per table and a comparison", async ({ page }) => {
  await page.goto("/?example=e_coli_core");
  await page.locator('[data-arithmetic="both"]').check();
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();

  // Both arithmetics: every row twice. e_coli_core has 1 objective, 95 reactions and 137
  // gene products, so one arithmetic is 1 + 95 + 95 + 137 rows and both are twice that.
  await expect(page.locator("[data-progress]")).toHaveAttribute("aria-valuemax", "656");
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

test("a finished run saves as a FROG archive", async ({ page }) => {
  await page.goto("/?example=e_coli_core");
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  await expect(page.locator("[data-tab]")).toHaveCount(4, { timeout: 180_000 });

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-archive-download]").click(),
  ]);
  expect(download.suggestedFilename()).toBe("e_coli_core_FROG.omex");

  // A real zip, holding the model, a manifest and the four tables under the format's names.
  const path = await download.path();
  const bytes = new Uint8Array(await readFile(path));
  const files = unzipSync(bytes);
  expect(Object.keys(files).sort()).toEqual([
    "FROG/fbc-core/01_objective.tsv",
    "FROG/fbc-core/02_fva.tsv",
    "FROG/fbc-core/03_gene_deletion.tsv",
    "FROG/fbc-core/04_reaction_deletion.tsv",
    "FROG/fbc-core/metadata.json",
    "e_coli_core.xml",
    "manifest.xml",
  ]);

  const objective = new TextDecoder().decode(files["FROG/fbc-core/01_objective.tsv"]);
  expect(objective.split("\n")[0]).toBe("model\tobjective\tstatus\tvalue");
  // The optimum of e_coli_core, at full precision rather than at what the page displays.
  expect(objective).toContain("0.8739215069684303");

  const manifest = new TextDecoder().decode(files["manifest.xml"]);
  expect(manifest).toContain(
    'format="http://identifiers.org/combine.specifications/frog-objective-version-1"',
  );

  // The report names the solver its numbers came from, as the engine names it.
  const metadata = JSON.parse(new TextDecoder().decode(files["FROG/fbc-core/metadata.json"])) as {
    software: Record<string, { name: string; version: string }>;
  };
  expect(metadata.software["solver"]?.name).toBe("feasible");
  expect(metadata.software["solver"]?.version).toMatch(/^\d+\.\d+\.\d+$/u);
});

test("an archive with a report in it is compared against the run", async ({ page }) => {
  await page.goto("/");
  await page
    .locator('input[type="file"]')
    .setInputFiles("../src/fbc_curation/resources/examples/frogs/e_coli_core_FROG.omex");

  // The model came out of the archive, under its own name rather than the archive's.
  await expect(page.locator("[data-opened]")).toContainText("e_coli_core.xml");

  await page.getByRole("button", { name: "Compute the FROG tables" }).click();
  await expect(page.locator('[data-tab="comparison"]')).toBeVisible({ timeout: 180_000 });
  await page.getByRole("tab", { name: "Comparison" }).click();

  // Four reports ride in that archive, so each is a pair to pick from.
  await expect(page.locator("[data-pair] [data-pick]").first()).toContainText("Optimization vs");
  await expect(page.locator("[data-verdict]")).toContainText(/agree/i);
});

test("the progress bar counts real rows and the estimate holds up", async ({ page }) => {
  // iJR904 in a browser is the case this exists for: a wait long enough that a visitor needs
  // to be told how long. e_coli_core finishes before a bar could be read.
  test.setTimeout(600000);
  await page.goto("/?example=iJR904");
  await page.getByRole("button", { name: "Compute the FROG tables" }).click();

  const bar = page.locator("[data-progress]");
  await expect(bar).toBeVisible({ timeout: 60000 });

  // The denominator is the model's own size, known before any row exists: iJR904 has 1075
  // reactions and 904 gene products, so the variability and reaction deletion tables have
  // 1075 rows each, the gene deletion table 904, and the objective one.
  await expect(bar).toHaveAttribute("aria-valuemax", "3055", { timeout: 60000 });

  // The bar moves inside a table, which is what the engine's description bought: before it,
  // the only progress there was to report was tables finished, out of four.
  await expect
    .poll(async () => Number(await bar.getAttribute("aria-valuenow")), { timeout: 120000 })
    .toBeGreaterThan(0);

  // An estimate appears, and it is a measurement rather than a placeholder.
  const remaining = page.locator("[data-remaining]");
  await expect(remaining).toContainText(/left/, { timeout: 180000 });
  const said = await remaining.textContent();
  const predicted = secondsIn(said ?? "");
  expect(predicted, `could not read a time from ${said}`).toBeGreaterThan(0);

  const at = Date.now();
  await expect(page.getByRole("tab", { name: "Flux variability" })).toBeVisible({
    timeout: 480000,
  });
  const actual = (Date.now() - at) / 1000;

  // Within a factor of two, which is loose enough for a machine under load and tight enough
  // to catch the bug this assertion was written for: an estimate summed over only the tables
  // measured so far said "a moment" with fifteen seconds to go, three times out. Measured on
  // this model it lands inside ten percent - 13 s against 12.0 s, 13 s against 13.1 s, 12 s
  // against 12.1 s over three runs - so a factor of two means something has broken rather
  // than that the machine was busy.
  expect(actual).toBeGreaterThan(predicted / 2);
  expect(actual).toBeLessThan(predicted * 2);

  // Every row the model has was answered, and the bar says so.
  await expect(bar).toHaveAttribute("aria-valuenow", "3055");
});

/** The seconds in "about 2.5 min left" or "about 40 s left". */
function secondsIn(said: string): number {
  const minutes = /([\d.]+)\s*min/u.exec(said);
  if (minutes?.[1] !== undefined) {
    return Number(minutes[1]) * 60;
  }
  const seconds = /([\d.]+)\s*s/u.exec(said);
  if (seconds?.[1] !== undefined) {
    return Number(seconds[1]);
  }
  // "a moment": under five seconds, which the page declines to put a number on.
  return /a moment/u.test(said) ? 5 : 0;
}
