import { describe, expect, it } from "vitest";

import type { Row } from "../../src/engine/engine";
import { FROG_FILES, frogTables, metadataFor, manifestFor } from "../../src/model/frog";

const RESULTS = new Map<string, Row[]>([
  ["objective", [{ objective_id: "obj", status: "optimal", value: 0.8739215069684303 }]],
  [
    "fva",
    [
      {
        reaction: "R_ACALD",
        flux: 0,
        status: "optimal",
        minimum: 0,
        maximum: 0,
      },
      { reaction: "R_PFK", flux: 7.477, status: "infeasible", minimum: null, maximum: null },
    ],
  ],
  ["reactionDeletion", [{ id: "R_ACALD", status: "optimal", value: 0.873 }]],
  ["geneDeletion", [{ id: "G_b0008", status: "optimal", value: 0.873 }]],
]);

const tables = (model = "e_coli_core.xml") => frogTables(RESULTS, model, 1);

describe("the FROG tables", () => {
  it("writes the format's own columns, in the format's own order", () => {
    const written = tables();
    expect(written[FROG_FILES.objective]?.split("\n")[0]).toBe("model\tobjective\tstatus\tvalue");
    expect(written[FROG_FILES.fva]?.split("\n")[0]).toBe(
      "model\tobjective\treaction\tflux\tstatus\tminimum\tmaximum\tfraction_optimum",
    );
    expect(written[FROG_FILES.geneDeletion]?.split("\n")[0]).toBe(
      "model\tobjective\tgene\tstatus\tvalue",
    );
    expect(written[FROG_FILES.reactionDeletion]?.split("\n")[0]).toBe(
      "model\tobjective\treaction\tstatus\tvalue",
    );
  });

  it("carries the model filename and the objective into every row", () => {
    const row = tables()[FROG_FILES.reactionDeletion]?.split("\n")[1];
    expect(row).toBe("e_coli_core.xml\tobj\tR_ACALD\toptimal\t0.873");
  });

  it("writes a value at full precision, not at the six digits the page shows", () => {
    expect(tables()[FROG_FILES.objective]).toContain("0.8739215069684303");
  });

  it("writes a missing number as an empty field, as the specification requires", () => {
    const row = tables()[FROG_FILES.fva]?.split("\n")[2];
    expect(row).toBe("e_coli_core.xml\tobj\tR_PFK\t7.477\tinfeasible\t\t\t1");
  });

  it("carries the fraction of optimum the run used", () => {
    const row = frogTables(RESULTS, "m.xml", 0.9)[FROG_FILES.fva]?.split("\n")[1];
    expect(row?.endsWith("\t0.9")).toBe(true);
  });

  it("ends with a newline, so the last row is a line", () => {
    expect(tables()[FROG_FILES.objective]?.endsWith("\n")).toBe(true);
  });
});

describe("the metadata", () => {
  const metadata = (over = {}) =>
    JSON.parse(
      metadataFor({
        model: "e_coli_core.xml",
        md5: "4574760460afe9e1b3388dc15f354706",
        sha256: "b4db",
        date: "2026-12-08",
        ...over,
      }),
    );

  it("names the file the report is about and both its digests", () => {
    expect(metadata()).toMatchObject({
      model_filename: "e_coli_core.xml",
      model_md5: "4574760460afe9e1b3388dc15f354706",
      model_sha256: "b4db",
      frog_date: "2026-12-08",
    });
  });

  it("names the engine that computed it and the browser it ran in", () => {
    const written = metadata();
    expect(written.software["fbc-core"]).toMatchObject({ name: "fbc-core" });
    expect(written.software.frog).toMatchObject({ name: "fbc_curation" });
    expect(typeof written.environment).toBe("string");
  });

  it("omits a field it has no value for rather than writing null", () => {
    // The FROG metadata schema leaves optional properties out; a null is not the same thing.
    expect(JSON.stringify(metadata({ sha256: undefined }))).not.toContain("null");
    expect("model_sha256" in metadata({ sha256: undefined })).toBe(false);
  });

  it("gives the report an id that says which curator produced it", () => {
    expect(metadata().frog_id).toBe("fbc-core_tsv");
  });
});

describe("the manifest", () => {
  const manifest = manifestFor("e_coli_core.xml", ["fbc-core"]);

  it("declares the archive, itself and the model, with the model as the master", () => {
    expect(manifest).toContain(
      '<content location="." format="http://identifiers.org/combine.specifications/omex" master="false" />',
    );
    expect(manifest).toContain(
      '<content location="./e_coli_core.xml" format="http://identifiers.org/combine.specifications/sbml" master="true" />',
    );
  });

  it("declares each table with the format URI that identifies it", () => {
    // A reader keys on the format, never on the path: a table declared with the wrong URI,
    // or with none, is a table the reader does not see.
    for (const [path, format] of [
      ["metadata.json", "frog-metadata-version-1"],
      ["01_objective.tsv", "frog-objective-version-1"],
      ["02_fva.tsv", "frog-fva-version-1"],
      ["03_gene_deletion.tsv", "frog-genedeletion-version-1"],
      ["04_reaction_deletion.tsv", "frog-reactiondeletion-version-1"],
    ]) {
      expect(manifest).toContain(
        `<content location="./FROG/fbc-core/${path}" format="http://identifiers.org/combine.specifications/${format}" master="false" />`,
      );
    }
  });

  it("declares one set of entries per curator", () => {
    const both = manifestFor("m.xml", ["fbc-core", "fbc-core-exact"]);
    expect(both.match(/frog-objective-version-1/gu)).toHaveLength(2);
  });
});
