import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { load } from "fbc-core";
import { describe, expect, it } from "vitest";

import { ENGINE_VERSION } from "../../src/build";
import { archiveToWrite } from "../../src/model/archive";

/** The engine this build bundles, asked directly rather than through the build's constants. */
async function about() {
  const wasm = readFileSync(resolve(__dirname, "../../node_modules/fbc-core/fbc_core.wasm"));
  return (await load(wasm)).about;
}

describe("the metadata of a report the page writes", () => {
  const spec = archiveToWrite({
    model: "<sbml/>",
    filename: "e_coli_core.xml",
    results: new Map(),
    reports: [
      { curator: "fbc-core", suffix: "" },
      { curator: "fbc-core-exact", suffix: ":exact" },
    ],
    fractionOfOptimum: 1,
    date: "2026-12-08",
  });

  it("names the solver compiled into the engine, as the engine names it", async () => {
    const engine = await about();
    for (const report of spec.reports) {
      const software = (report.metadata as { software: Record<string, unknown> }).software;
      expect(software["solver"]).toEqual({
        name: engine.solver,
        version: engine.solverVersion,
        url: "https://crates.io/crates/feasible",
      });
      expect(software["fbc-core"]).toMatchObject({ name: "fbc-core", version: engine.version });
    }
    expect(ENGINE_VERSION).toBe(engine.version);
  });

  it("tells the two arithmetics apart by the report's id", () => {
    expect(spec.reports.map((r) => (r.metadata as { frog_id: string }).frog_id)).toEqual([
      "fbc-core",
      "fbc-core-exact",
    ]);
  });
});
