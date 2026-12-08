// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { planFor } from "../../src/engine/plan";
import RunPage from "../../src/pages/RunPage.vue";
import { router } from "../../src/router";
import { useRunStore } from "../../src/stores/run";

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

const fva = (maximum: number) => [
  { reaction: "R1", status: "optimal", flux: 0, minimum: 0, maximum },
];

function finished(choice: "float" | "both", results: [string, ReturnType<typeof fva>][] = []) {
  const run = useRunStore();
  run.source = { filename: "e_coli_core.xml", text: "<sbml/>", origin: "example" };
  run.tables = Object.fromEntries(
    planFor(choice).map((task) => [
      task.id,
      { table: task.table, mode: task.mode, state: "done" as const, rows: 1, seconds: 0.1 },
    ]),
  );
  run.results = new Map(results);
  run.state = "done";
  return mount(RunPage, { global: { plugins: [router] } });
}

describe("the results of a run in one arithmetic", () => {
  it("offers no arithmetic to choose between, because there is only one", () => {
    expect(finished("float").find("[data-arithmetic-pick]").exists()).toBe(false);
  });

  it("offers no comparison, because there is nothing to compare", () => {
    expect(finished("float").find('[data-tab="comparison"]').exists()).toBe(false);
  });

  it("shows one tab per table", () => {
    expect(finished("float").findAll("[data-tab]")).toHaveLength(4);
  });
});

describe("the results of a run in both arithmetics", () => {
  it("still shows one tab per table, not two", () => {
    const tabs = finished("both").findAll("[data-tab]");
    // Four tables and the comparison: never eight.
    expect(tabs.map((tab) => tab.attributes("data-tab"))).toEqual([
      "objective",
      "fva",
      "reactionDeletion",
      "geneDeletion",
      "comparison",
    ]);
  });

  it("offers the two arithmetics to choose which one the tables show", () => {
    const picks = finished("both").findAll("[data-arithmetic-pick] [data-pick]");
    expect(picks.map((pick) => pick.attributes("data-pick"))).toEqual(["float", "exact"]);
  });

  it("starts on floating point, which is the ordinary answer", () => {
    const page = finished("both", [
      ["fva", fva(1)],
      ["fva:exact", fva(2)],
    ]);
    expect(page.get('[data-pick="float"]').attributes("aria-pressed")).toBe("true");
  });

  it("shows the other arithmetic's numbers once it is chosen", async () => {
    const page = finished("both", [
      ["fva", fva(1)],
      ["fva:exact", fva(2)],
    ]);
    await page.get('[data-tab="fva"]').trigger("click");
    expect(page.text()).toContain("1");
    await page.get('[data-pick="exact"]').trigger("click");
    expect(page.get('[data-pick="exact"]').attributes("aria-pressed")).toBe("true");
  });

  it("hides the arithmetic choice on the comparison tab, which shows both", async () => {
    const page = finished("both");
    await page.get('[data-tab="comparison"]').trigger("click");
    expect(page.find("[data-arithmetic-pick]").exists()).toBe(false);
  });

  it("holds the two against each other on the comparison tab", async () => {
    const page = finished("both", [
      ["fva", fva(1)],
      ["fva:exact", fva(1.5)],
    ]);
    await page.get('[data-tab="comparison"]').trigger("click");
    expect(page.get("[data-verdict]").text()).toMatch(/differ/iu);
    expect(page.get("[data-difference]").text()).toContain("R1");
  });
});
