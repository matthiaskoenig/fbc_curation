import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import type { Row } from "../../src/engine/engine";
import { readFrogReports, writeArchive } from "../../src/model/omex";

const RESULTS = new Map<string, Row[]>([
  ["objective", [{ objective_id: "obj", status: "optimal", value: 0.873 }]],
  ["fva", [{ reaction: "R1", flux: 0, status: "optimal", minimum: 0, maximum: 1 }]],
  ["reactionDeletion", [{ id: "R1", status: "optimal", value: 0.8 }]],
  ["geneDeletion", [{ id: "G1", status: "optimal", value: 0.8 }]],
]);

const MODEL = '<?xml version="1.0"?><sbml level="3" version="1"/>';

const archive = async (over = {}) =>
  await writeArchive({
    model: MODEL,
    filename: "e_coli_core.xml",
    results: RESULTS,
    reports: [{ curator: "fbc-core", arithmetic: "float", suffix: "" }],
    fractionOfOptimum: 1,
    ...over,
  });

const entries = async (over = {}) => unzipSync(await archive(over));
const text = (files: Record<string, Uint8Array>, path: string) =>
  new TextDecoder().decode(files[path]);

describe("writing an archive", () => {
  it("carries the model at the root, under its own name", async () => {
    expect(text(await entries(), "e_coli_core.xml")).toBe(MODEL);
  });

  it("carries a manifest, the four tables and the metadata for the curator", async () => {
    const files = await entries();
    expect(Object.keys(files).sort()).toEqual([
      "FROG/fbc-core/01_objective.tsv",
      "FROG/fbc-core/02_fva.tsv",
      "FROG/fbc-core/03_gene_deletion.tsv",
      "FROG/fbc-core/04_reaction_deletion.tsv",
      "FROG/fbc-core/metadata.json",
      "e_coli_core.xml",
      "manifest.xml",
    ]);
  });

  it("digests the model, so a report can be tied to the file it is about", async () => {
    const written = JSON.parse(text(await entries(), "FROG/fbc-core/metadata.json"));
    expect(written.model_md5).toMatch(/^[0-9a-f]{32}$/u);
    expect(written.model_sha256).toMatch(/^[0-9a-f]{64}$/u);
  });

  it("writes one directory per report when both arithmetics ran", async () => {
    const files = await entries({
      results: new Map([...RESULTS, ["fva:exact", RESULTS.get("fva")!]]),
      reports: [
        { curator: "fbc-core", arithmetic: "float", suffix: "" },
        { curator: "fbc-core-exact", arithmetic: "exact", suffix: ":exact" },
      ],
    });
    expect(Object.keys(files)).toContain("FROG/fbc-core-exact/02_fva.tsv");
    expect(text(files, "manifest.xml")).toContain("./FROG/fbc-core-exact/02_fva.tsv");
  });
});

describe("reading an archive", () => {
  it("finds the report it just wrote, by the formats in the manifest", async () => {
    const found = readFrogReports(await archive());
    expect(found).toHaveLength(1);
    expect(found[0]?.curator).toBe("fbc-core_tsv");
    expect(found[0]?.model).toBe("e_coli_core.xml");
  });

  it("gives the rows back with the engine's own keys, ready to compare", async () => {
    const [report] = readFrogReports(await archive());
    expect(report?.tables.objective).toEqual([
      { objective_id: "obj", status: "optimal", value: 0.873 },
    ]);
    expect(report?.tables.fva).toEqual([
      { reaction: "R1", flux: 0, status: "optimal", minimum: 0, maximum: 1 },
    ]);
    expect(report?.tables.geneDeletion).toEqual([{ id: "G1", status: "optimal", value: 0.8 }]);
  });

  it("reads an empty field back as no value, not as zero", async () => {
    const files = unzipSync(await archive());
    files["FROG/fbc-core/02_fva.tsv"] = new TextEncoder().encode(
      "model\tobjective\treaction\tflux\tstatus\tminimum\tmaximum\tfraction_optimum\n" +
        "m.xml\tobj\tR1\t\tinfeasible\t\t\t1\n",
    );
    const { zipSync } = await import("fflate");
    const [report] = readFrogReports(zipSync(files));
    expect(report?.tables.fva[0]).toMatchObject({ minimum: null, maximum: null, flux: null });
  });

  it("finds nothing in an archive that carries no FROG report", async () => {
    const { zipSync } = await import("fflate");
    const bare = zipSync({
      "manifest.xml": new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?>\n<omexManifest xmlns="http://identifiers.org/combine.specifications/omex-manifest">\n  <content location="./m.xml" format="http://identifiers.org/combine.specifications/sbml" master="true" />\n</omexManifest>\n',
      ),
      "m.xml": new TextEncoder().encode(MODEL),
    });
    expect(readFrogReports(bare)).toEqual([]);
  });

  it("finds the model an archive carries, so it can be run", async () => {
    const { modelIn } = await import("../../src/model/omex");
    expect(modelIn(await archive())).toEqual({ filename: "e_coli_core.xml", text: MODEL });
  });
});
