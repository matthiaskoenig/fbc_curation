import { describe, expect, it } from "vitest";

import type { Row } from "../../src/engine/engine";
import { planFor } from "../../src/engine/plan";
import type { TableProgress } from "../../src/stores/run";
import { tabsFor } from "../../src/pages/tabs";

const progress = (choice: "float" | "exact" | "both"): Record<string, TableProgress> =>
  Object.fromEntries(
    planFor(choice).map((task) => [
      task.id,
      { table: task.table, mode: task.mode, state: "waiting" as const, rows: 0, seconds: 0 },
    ]),
  );

describe("tabsFor", () => {
  it("gives one tab per table of a floating point run, named plainly", () => {
    const tabs = tabsFor(progress("float"), new Map(), undefined);
    expect(tabs.map((tab) => tab.key)).toEqual([
      "objective",
      "fva",
      "reactionDeletion",
      "geneDeletion",
    ]);
    expect(tabs.map((tab) => tab.label)).toEqual([
      "Objective",
      "Flux variability",
      "Reaction deletion",
      "Gene deletion",
    ]);
  });

  it("names the arithmetic on a tab when a run produced both", () => {
    const tabs = tabsFor(progress("both"), new Map(), undefined);
    expect(tabs).toHaveLength(8);
    expect(tabs.find((tab) => tab.key === "fva:exact")?.label).toBe("Flux variability (exact)");
    expect(tabs.find((tab) => tab.key === "fva")?.label).toBe("Flux variability");
  });

  it("hands a tab the rows its own task produced", () => {
    const rows: Row[] = [{ reaction: "a", status: "optimal", minimum: 0, maximum: 1 }];
    const tabs = tabsFor(progress("both"), new Map([["fva:exact", rows]]), undefined);
    expect(tabs.find((tab) => tab.key === "fva:exact")?.rows).toBe(rows);
    expect(tabs.find((tab) => tab.key === "fva")?.rows).toBeNull();
  });

  it("gives the optimum only to the tables drawn against it", () => {
    const tabs = tabsFor(progress("float"), new Map(), 0.87);
    expect(tabs.find((tab) => tab.key === "reactionDeletion")?.reference).toBe(0.87);
    expect(tabs.find((tab) => tab.key === "geneDeletion")?.reference).toBe(0.87);
    expect(tabs.find((tab) => tab.key === "fva")?.reference).toBeUndefined();
  });

  it("names the file each table would be downloaded as", () => {
    const tabs = tabsFor(progress("both"), new Map(), undefined, "e_coli_core.xml");
    expect(tabs.find((tab) => tab.key === "fva")?.filename).toBe("e_coli_core_fva.tsv");
    expect(tabs.find((tab) => tab.key === "fva:exact")?.filename).toBe("e_coli_core_fva_exact.tsv");
  });

  it("says whether a table without rows yet is running or still waiting", () => {
    const tables = progress("float");
    tables["fva"]!.state = "running";
    const tabs = tabsFor(tables, new Map(), undefined);
    expect(tabs.find((tab) => tab.key === "fva")?.pending).toMatch(/Computing/u);
    expect(tabs.find((tab) => tab.key === "geneDeletion")?.pending).toMatch(/Waiting/u);
  });
});
