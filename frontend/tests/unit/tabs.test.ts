import { describe, expect, it } from "vitest";

import type { Row } from "../../src/engine/engine";
import { planFor } from "../../src/engine/plan";
import type { TableProgress } from "../../src/stores/run";
import { arithmeticsIn, comparisonFor, tabsFor } from "../../src/pages/tabs";

const progress = (choice: "float" | "exact" | "both"): Record<string, TableProgress> =>
  Object.fromEntries(
    planFor(choice).map((task) => [
      task.resultId,
      {
        table: task.table,
        mode: task.mode,
        state: "waiting" as const,
        rows: 0,
        planned: 0,
        seconds: 0,
        piecesDone: 0,
        pieces: 1,
      },
    ]),
  );

const fva = (maximum: number): Row[] => [
  { reaction: "R1", status: "optimal", flux: 0, minimum: 0, maximum },
];

describe("tabsFor", () => {
  it("gives one tab per table, named plainly", () => {
    expect(tabsFor(progress("float"), new Map(), "float").map((tab) => tab.key)).toEqual([
      "objective",
      "fva",
      "reactionDeletion",
      "geneDeletion",
    ]);
  });

  it("gives one tab per table when both arithmetics ran, not two", () => {
    // The arithmetic is chosen beside the tables, not by having two of every tab.
    const tabs = tabsFor(progress("both"), new Map(), "float");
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

  it("shows the arithmetic that is selected", () => {
    const results = new Map([
      ["fva", fva(1)],
      ["fva:exact", fva(2)],
    ]);
    const float = tabsFor(progress("both"), results, "float");
    const exact = tabsFor(progress("both"), results, "exact");
    expect(float.find((tab) => tab.key === "fva")?.rows).toEqual(fva(1));
    expect(exact.find((tab) => tab.key === "fva")?.rows).toEqual(fva(2));
  });

  it("names the downloaded file after the arithmetic that is selected", () => {
    const tabs = tabsFor(progress("both"), new Map(), "exact", 0.9, "e_coli_core.xml");
    expect(tabs.find((tab) => tab.key === "fva")?.filename).toBe("e_coli_core_fva_exact.tsv");
  });

  it("says whether a table without rows yet is running or still waiting", () => {
    const tables = progress("float");
    tables["fva"]!.state = "running";
    const tabs = tabsFor(tables, new Map(), "float");
    expect(tabs.find((tab) => tab.key === "fva")?.pending).toMatch(/Computing/u);
    expect(tabs.find((tab) => tab.key === "geneDeletion")?.pending).toMatch(/Waiting/u);
  });

  it("gives the optimum only to the tables drawn against it", () => {
    const tabs = tabsFor(progress("float"), new Map(), "float", 0.87);
    expect(tabs.find((tab) => tab.key === "reactionDeletion")?.reference).toBe(0.87);
    expect(tabs.find((tab) => tab.key === "fva")?.reference).toBeUndefined();
  });
});

describe("arithmeticsIn", () => {
  it("names the one a single run used", () =>
    expect(arithmeticsIn(progress("exact"))).toEqual(["exact"]));

  it("names both when both ran, floating point first", () =>
    expect(arithmeticsIn(progress("both"))).toEqual(["float", "exact"]));
});

const found = (curator: string, maximum: number) => ({
  curator,
  model: "m.xml",
  tables: {
    objective: [{ objective_id: "obj", status: "optimal", value: 0.8 }],
    fva: fva(maximum),
    reactionDeletion: [],
    geneDeletion: [],
  },
});

describe("comparisonsFor", () => {
  it("compares a run against a report the archive brought", async () => {
    const { comparisonsFor } = await import("../../src/pages/tabs");
    const all = comparisonsFor(progress("float"), new Map([["fva", fva(1)]]), [
      found("cobrapy", 1),
    ]);
    expect(all.map((one) => one.right)).toEqual(["cobrapy"]);
    expect(all[0]?.brought).toBe(true);
  });

  it("drops the suffix the format uses to tell a TSV report from a JSON one", async () => {
    // "cobrapy_tsv" is how the archive keeps two copies of one report apart. A reader is
    // being told which curator produced it, and that is "cobrapy".
    const { comparisonsFor } = await import("../../src/pages/tabs");
    const all = comparisonsFor(progress("float"), new Map(), [found("cobrapy_tsv", 1)]);
    expect(all[0]?.right).toBe("cobrapy");
    expect(all[0]?.left).toBe("Optimization");
    expect(all[0]?.agree).toBeNull();
  });

  it("compares both arithmetics against each other and against what was brought", async () => {
    const { comparisonsFor } = await import("../../src/pages/tabs");
    const results = new Map([
      ["fva", fva(1)],
      ["fva:exact", fva(1)],
    ]);
    const all = comparisonsFor(progress("both"), results, [found("cobrapy", 1)]);
    expect(all.map((one) => `${one.left} vs ${one.right}`)).toEqual([
      "Optimization vs Exact",
      "Optimization vs cobrapy",
      "Exact vs cobrapy",
    ]);
  });

  it("has nothing to compare when one arithmetic ran and nothing was brought", async () => {
    const { comparisonsFor } = await import("../../src/pages/tabs");
    expect(comparisonsFor(progress("float"), new Map(), [])).toEqual([]);
  });

  it("reports a brought report that disagrees", async () => {
    const { comparisonsFor } = await import("../../src/pages/tabs");
    const all = comparisonsFor(progress("float"), new Map([["fva", fva(1)]]), [
      found("cobrapy", 1.5),
    ]);
    expect(all[0]?.tables.find((table) => table.table === "fva")?.differences).toHaveLength(1);
  });
});

describe("comparisonFor", () => {
  it("is nothing when only one arithmetic ran, since there is nothing to compare", () => {
    expect(comparisonFor(progress("float"), new Map())).toBeNull();
  });

  it("compares each table of one arithmetic against the other", () => {
    const results = new Map([
      ["fva", fva(1)],
      ["fva:exact", fva(1)],
    ]);
    const comparison = comparisonFor(progress("both"), results);
    expect(comparison?.tables.map((table) => table.table)).toEqual([
      "objective",
      "fva",
      "reactionDeletion",
      "geneDeletion",
    ]);
    expect(comparison?.tables.find((table) => table.table === "fva")?.agree).toBe(true);
  });

  it("reports a table the two arithmetics answered differently", () => {
    const results = new Map([
      ["fva", fva(1)],
      ["fva:exact", fva(1.5)],
    ]);
    const comparison = comparisonFor(progress("both"), results);
    expect(comparison?.agree).toBe(false);
    expect(comparison?.tables.find((table) => table.table === "fva")?.differences).toHaveLength(1);
  });

  it("stands by a difference it has already found while other tables still run", () => {
    // A disagreement is a disagreement: waiting for the rest of the run to finish before
    // saying so would hide the answer a reader is waiting for.
    const comparison = comparisonFor(
      progress("both"),
      new Map([
        ["fva", fva(1)],
        ["fva:exact", fva(1.5)],
      ]),
    );
    expect(comparison?.agree).toBe(false);
  });

  it("says a table is still waiting rather than calling it agreed", () => {
    // A table neither side has computed yet has nothing to say, and must not be counted
    // as two sides that agree.
    const comparison = comparisonFor(progress("both"), new Map([["fva", fva(1)]]));
    expect(comparison?.tables.find((table) => table.table === "fva")?.ready).toBe(false);
    expect(comparison?.agree).toBeNull();
  });
});
