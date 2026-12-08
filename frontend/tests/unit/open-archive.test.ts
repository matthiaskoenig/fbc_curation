import { describe, expect, it } from "vitest";

import { loadFromFile } from "../../src/model/load";
import { writeArchive } from "../../src/model/omex";
import type { Row } from "../../src/engine/engine";

const MODEL = '<?xml version="1.0"?><sbml level="3" version="1"/>';
const RESULTS = new Map<string, Row[]>([
  ["objective", [{ objective_id: "obj", status: "optimal", value: 0.873 }]],
  ["fva", [{ reaction: "R1", flux: 0, status: "optimal", minimum: 0, maximum: 1 }]],
  ["reactionDeletion", [{ id: "R1", status: "optimal", value: 0.8 }]],
  ["geneDeletion", [{ id: "G1", status: "optimal", value: 0.8 }]],
]);

/** The archive as a file, the way a browser hands one over. */
const fileOf = (bytes: Uint8Array, name: string) => new File([new Uint8Array(bytes).buffer], name);

const archiveFile = async (name = "e_coli_core_FROG.omex") =>
  fileOf(
    await writeArchive({
      model: MODEL,
      filename: "e_coli_core.xml",
      results: RESULTS,
      reports: [{ curator: "cobrapy", arithmetic: "float", suffix: "" }],
      fractionOfOptimum: 1,
    }),
    name,
  );

describe("opening a COMBINE archive", () => {
  it("takes the model out of it, named as the archive names it", async () => {
    const source = await loadFromFile(await archiveFile());
    expect(source.text).toBe(MODEL);
    expect(source.filename).toBe("e_coli_core.xml");
    expect(source.origin).toBe("upload");
  });

  it("keeps the reports the archive already carries, to compare a run against", async () => {
    const source = await loadFromFile(await archiveFile());
    expect(source.reports?.map((report) => report.curator)).toEqual(["cobrapy_tsv"]);
    expect(source.reports?.[0]?.tables.fva).toEqual([
      { reaction: "R1", flux: 0, status: "optimal", minimum: 0, maximum: 1 },
    ]);
  });

  it("opens an archive that carries no report, which is just a model in a box", async () => {
    const { zipSync } = await import("fflate");
    const bare = zipSync({
      "manifest.xml": new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?>\n<omexManifest xmlns="http://identifiers.org/combine.specifications/omex-manifest">\n  <content location="./m.xml" format="http://identifiers.org/combine.specifications/sbml" master="true" />\n</omexManifest>\n',
      ),
      "m.xml": new TextEncoder().encode(MODEL),
    });
    const source = await loadFromFile(fileOf(bare, "bare.omex"));
    expect(source.filename).toBe("m.xml");
    expect(source.reports).toEqual([]);
  });

  it("says plainly when an archive holds no model at all", async () => {
    const { zipSync } = await import("fflate");
    const empty = zipSync({ "readme.txt": new TextEncoder().encode("nothing here") });
    await expect(loadFromFile(fileOf(empty, "empty.omex"))).rejects.toThrow(/no SBML model/iu);
  });

  it("still refuses a file that is neither a model nor an archive", async () => {
    await expect(loadFromFile(new File(["x"], "notes.txt"))).rejects.toThrow(/not an SBML/iu);
  });
});
