import { describe, expect, it } from "vitest";

import type { ArchiveContents } from "../../src/engine/engine";
import { loadFromFile } from "../../src/model/load";

const MODEL = '<?xml version="1.0"?><sbml level="3" version="1"/>';

/** The archive as a file, the way a browser hands one over. The bytes are never read here. */
const fileOf = (name: string) => new File([new Uint8Array([0]).buffer], name);

/**
 * What the engine answers for an archive, in the shape it answers it.
 *
 * The engine is not run: it would mean instantiating the module in a worker, which this
 * environment has neither of, and what the archive looks like inside is the engine's own
 * business and is tested there. What is tested here is what the page makes of the answer.
 */
function held(reports: ArchiveContents["reports"] = []): ArchiveContents {
  return { filename: "e_coli_core.xml", model: MODEL, reports };
}

const COBRAPY: ArchiveContents["reports"][number] = {
  key: "cobrapy",
  location: "./FROG/cobrapy/metadata.json",
  report: {
    metadata: { frog_id: "cobrapy_tsv", model_filename: "e_coli_core.xml" },
    objective: [{ model: "e_coli_core.xml", objective: "obj", status: "optimal", value: 0.873 }],
    fva: [
      {
        model: "e_coli_core.xml",
        objective: "obj",
        reaction: "R1",
        flux: 0,
        status: "optimal",
        minimum: 0,
        maximum: 1,
        fraction_optimum: 1,
      },
    ],
    reaction_deletion: [
      { model: "e_coli_core.xml", objective: "obj", reaction: "R1", status: "optimal", value: 0.8 },
    ],
    gene_deletion: [
      { model: "e_coli_core.xml", objective: "obj", gene: "G1", status: "optimal", value: 0.8 },
    ],
  },
};

describe("opening a COMBINE archive", () => {
  it("takes the model out of it, named as the archive names it", async () => {
    const source = await loadFromFile(fileOf("e_coli_core_FROG.omex"), () =>
      Promise.resolve(held()),
    );
    expect(source.text).toBe(MODEL);
    expect(source.filename).toBe("e_coli_core.xml");
    expect(source.origin).toBe("upload");
  });

  it("keeps the reports the archive already carries, to compare a run against", async () => {
    const source = await loadFromFile(fileOf("e_coli_core_FROG.omex"), () =>
      Promise.resolve(held([COBRAPY])),
    );
    expect(source.reports?.map((report) => report.curator)).toEqual(["cobrapy_tsv"]);
  });

  it("narrows a report's rows to the shape the run's own tables have", async () => {
    // A report repeats the model, the objective and the fraction in every row, because it
    // is read on its own. The run's tables do not, and the two are held against each other,
    // so what comes out of an archive has to be the same shape as what the engine answers.
    const source = await loadFromFile(fileOf("e_coli_core_FROG.omex"), () =>
      Promise.resolve(held([COBRAPY])),
    );
    const tables = source.reports?.[0]?.tables;
    expect(tables?.fva).toEqual([
      { reaction: "R1", flux: 0, status: "optimal", minimum: 0, maximum: 1 },
    ]);
    expect(tables?.objective).toEqual([{ objective_id: "obj", status: "optimal", value: 0.873 }]);
    expect(tables?.geneDeletion).toEqual([{ id: "G1", status: "optimal", value: 0.8 }]);
    expect(tables?.reactionDeletion).toEqual([{ id: "R1", status: "optimal", value: 0.8 }]);
  });

  it("opens an archive that carries no report, which is just a model in a box", async () => {
    const source = await loadFromFile(fileOf("bare.omex"), () => Promise.resolve(held()));
    expect(source.filename).toBe("e_coli_core.xml");
    expect(source.reports).toEqual([]);
  });

  it("passes on the engine's own words when it will not read the archive", async () => {
    // The engine says why - no model its manifest declares, or not a zip at all - and that
    // says more than anything the page could add on its behalf.
    const refused = () =>
      Promise.reject(new Error("the archive declares no SBML model as its master entry"));
    await expect(loadFromFile(fileOf("empty.omex"), refused)).rejects.toThrow(
      /declares no SBML model/iu,
    );
    await expect(loadFromFile(fileOf("empty.omex"), refused)).rejects.toThrow(/empty\.omex/u);
  });

  it("still refuses a file that is neither a model nor an archive", async () => {
    await expect(loadFromFile(new File(["x"], "notes.txt"))).rejects.toThrow(/not an SBML/iu);
  });
});
