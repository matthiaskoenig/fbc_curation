import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import {
  COLUMNS,
  type Engine,
  EngineError,
  type TableName,
  createEngine,
} from "../../src/engine/engine";

/** The module's own bytes, which `createEngine` accepts directly. */
const WASM = readFileSync(resolve(process.cwd(), "node_modules/fbc-core/fbc_core.wasm"));

const MODELS = resolve(process.cwd(), "../src/fbc_curation/resources/examples/models");
const FIXTURES = resolve(process.cwd(), "tests/unit/fixtures");

const model = (name: string) => readFileSync(resolve(MODELS, name), "utf8");
const fixture = (name: string) => readFileSync(resolve(FIXTURES, name), "utf8");

let engine: Engine;
let eColiCore: string;

beforeAll(async () => {
  engine = await createEngine(WASM);
  eColiCore = model("e_coli_core.xml");
});

describe("the engine", () => {
  it("gives one objective row for e_coli_core", async () => {
    const rows = await engine.run("objective", eColiCore);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("optimal");
    expect(rows[0]!.objective_id).toEqual(expect.any(String));
    expect(rows[0]!.objective_id).not.toBe("");
    expect(rows[0]!.value).toEqual(expect.any(Number));
  });

  it("gives one fva row per reaction", async () => {
    const rows = await engine.run("fva", eColiCore);
    expect(rows).toHaveLength(95);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(
        ["flux", "maximum", "minimum", "reaction", "status"].sort(),
      );
    }
  });

  it("gives one reaction deletion row per reaction", async () => {
    const rows = await engine.run("reactionDeletion", eColiCore);
    expect(rows).toHaveLength(95);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(["id", "status", "value"].sort());
    }
  });

  it("gives no gene deletion rows for a model with no genes", async () => {
    const rows = await engine.run("geneDeletion", model("e_coli_core_no_genes.xml"));
    expect(rows).toEqual([]);
  });

  it("reports the module's own reason for a document that is not sbml", async () => {
    await expect(engine.run("objective", "<nope/>")).rejects.toThrow(EngineError);
    await expect(engine.run("objective", "<nope/>")).rejects.not.toThrow(/^the engine failed$/);
  });

  it("reports a reason for a model with no fbc package", async () => {
    await expect(engine.run("objective", fixture("no-fbc.xml"))).rejects.toThrow(/objective|fbc/i);
  });

  it("carries the solver's own word for an infeasible objective", async () => {
    const objective = await engine.run("objective", fixture("infeasible.xml"));
    expect(objective[0]!.status).toBe("infeasible");
    expect(objective[0]!.value).toBeNull();

    const fva = await engine.run("fva", fixture("infeasible.xml"));
    expect(fva[0]!.status).toBe("infeasible");
    expect(fva[0]!.minimum).toBeNull();
    expect(fva[0]!.maximum).toBeNull();
  });

  it("shows only columns its rows actually carry", async () => {
    const tables: TableName[] = ["objective", "fva", "reactionDeletion", "geneDeletion"];
    for (const table of tables) {
      const rows = await engine.run(table, eColiCore);
      expect(rows.length, `${table} returned no rows to check columns against`).toBeGreaterThan(0);
      for (const column of COLUMNS[table]) {
        expect(rows[0]!, `${table}.${column.key}`).toHaveProperty(column.key);
      }
    }
  });

  // `fluxes` is a positional array with no identifiers to label it by, so there is nothing
  // honest the page could put in a header. It stays on the row and out of the table.
  it("does not show the objective's positional flux array", async () => {
    const rows = await engine.run("objective", eColiCore);
    expect(rows[0]!).toHaveProperty("fluxes");
    expect(COLUMNS.objective.map((column) => column.key)).not.toContain("fluxes");
  });
});

describe("the drawn columns", () => {
  it("says in the flux variability header that its scale is not linear", () => {
    // A bar a reader takes for linear would have them reading ratios off a log scale.
    const range = COLUMNS.fva.find((column) => column.render === "range");
    expect(range?.label).toMatch(/log/iu);
  });

  it("draws a deletion against the optimum rather than against its own column alone", () => {
    for (const table of ["reactionDeletion", "geneDeletion"] as const) {
      const drawn = COLUMNS[table].find((column) => column.render === "fraction");
      expect(drawn?.key).toBe("value");
      expect(drawn?.label).toMatch(/optimum/iu);
    }
  });
});
