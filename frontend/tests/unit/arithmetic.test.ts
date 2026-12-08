// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { planFor } from "../../src/engine/plan";
import { useSettingsStore } from "../../src/stores/settings";

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("the arithmetic a run uses", () => {
  it("defaults to floating point, which is what a FROG report is normally produced in", () =>
    expect(useSettingsStore().arithmetic).toBe("float"));

  it("persists a change", async () => {
    const store = useSettingsStore();
    store.arithmetic = "exact";
    await new Promise((resolve) => setTimeout(resolve, 0));
    setActivePinia(createPinia());
    expect(useSettingsStore().arithmetic).toBe("exact");
  });

  it("ignores a stored value it does not recognise", () => {
    localStorage.setItem("runfrog.settings", JSON.stringify({ arithmetic: "quantum" }));
    setActivePinia(createPinia());
    expect(useSettingsStore().arithmetic).toBe("float");
  });
});

describe("planFor", () => {
  it("runs the four tables once in one arithmetic", () => {
    const plan = planFor("float");
    expect(plan).toHaveLength(4);
    expect(plan.every((task) => task.mode === "float")).toBe(true);
    expect(plan[0]!.id).toBe("objective");
  });

  it("runs each table twice when both arithmetics are asked for", () => {
    const plan = planFor("both");
    expect(plan).toHaveLength(8);
    expect(plan.filter((task) => task.mode === "float")).toHaveLength(4);
    expect(plan.filter((task) => task.mode === "exact")).toHaveLength(4);
    expect(new Set(plan.map((task) => task.id)).size).toBe(8);
  });

  it("names a task after its table and its arithmetic, so a result map keeps them apart", () => {
    for (const task of planFor("both")) {
      expect(task.id).toBe(task.mode === "float" ? task.table : `${task.table}:exact`);
    }
  });

  it("runs the cheapest objective first in each arithmetic", () => {
    expect(planFor("exact")[0]!.table).toBe("objective");
  });
});
