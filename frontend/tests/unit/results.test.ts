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

function finished(
  choice: "float" | "both",
  results: [string, ReturnType<typeof fva>][] = [],
  reports: unknown[] = [],
) {
  const run = useRunStore();
  run.source = {
    filename: "e_coli_core.xml",
    text: "<sbml/>",
    origin: "example",
    reports: reports as never,
  };
  run.tables = Object.fromEntries(
    planFor(choice).map((task) => [
      task.resultId,
      {
        table: task.table,
        mode: task.mode,
        state: "done" as const,
        rows: 1,
        planned: 1,
        seconds: 0.1,
        piecesDone: 1,
        pieces: 1,
      },
    ]),
  );
  run.results = new Map(results);
  run.state = "done";
  return mount(RunPage, { global: { plugins: [router] } });
}

describe("saving the whole report", () => {
  it("offers the archive once the run is done", () => {
    expect(finished("float").get("[data-archive-download]").text()).toMatch(/omex|archive/iu);
  });

  it("names it after the model", () => {
    expect(
      finished("float").get("[data-archive-download]").attributes("data-archive-download"),
    ).toBe("e_coli_core_FROG.omex");
  });

  it("does not offer it before a run has finished", () => {
    setActivePinia(createPinia());
    const run = useRunStore();
    run.state = "running";
    const page = mount(RunPage, { global: { plugins: [router] } });
    expect(page.find("[data-archive-download]").exists()).toBe(false);
  });
});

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

const brought = (curator: string, maximum: number) => ({
  curator,
  model: "e_coli_core.xml",
  tables: {
    objective: [{ objective_id: "obj", status: "optimal", value: 0.8 }],
    fva: fva(maximum),
    reactionDeletion: [],
    geneDeletion: [],
  },
});

describe("a model opened from an archive that already held a report", () => {
  it("offers a comparison even though only one arithmetic ran", () => {
    const page = finished("float", [["fva", fva(1)]], [brought("cobrapy", 1)]);
    expect(page.find('[data-tab="comparison"]').exists()).toBe(true);
  });

  it("holds the run against what the archive brought", async () => {
    const page = finished("float", [["fva", fva(1)]], [brought("cobrapy", 1.5)]);
    await page.get('[data-tab="comparison"]').trigger("click");
    expect(page.get("[data-verdict]").text()).toMatch(/differ/iu);
    expect(page.get("[data-difference]").text()).toContain("R1");
  });

  it("offers each pair when there is more than one", async () => {
    const page = finished(
      "both",
      [
        ["fva", fva(1)],
        ["fva:exact", fva(1)],
      ],
      [brought("cobrapy", 1)],
    );
    await page.get('[data-tab="comparison"]').trigger("click");
    const picks = page.findAll("[data-pair] [data-pick]");
    expect(picks.map((pick) => pick.text())).toEqual([
      "Optimization vs Exact",
      "Optimization vs cobrapy",
      "Exact vs cobrapy",
    ]);
  });

  it("does not offer a pair picker when there is only one pair", async () => {
    const page = finished("float", [["fva", fva(1)]], [brought("cobrapy", 1)]);
    await page.get('[data-tab="comparison"]').trigger("click");
    expect(page.find("[data-pair]").exists()).toBe(false);
  });
});
