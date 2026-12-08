import { APP_VERSION, DOI_URL, ENGINE_URL, ENGINE_VERSION } from "../build";
import type { Cell, Row } from "../engine/engine";

/**
 * The FROG report as it is written to a COMBINE archive.
 *
 * The page's own tables carry the engine's column names, which are not the format's: a
 * reader of a FROG archive expects `model` and `objective` on every row, `gene` rather
 * than `id`, and `fraction_optimum` on each flux variability row. This module is the one
 * place that translation lives, and the names and layout here are the format's, taken
 * from `fbc_curation.frog` so that a report written in a browser and one written by
 * `runfrog` are the same report. The engine will grow its own writer (fbc-core issue 5)
 * so Rust, Python and the browser share one; until it does, this holds, and the end to
 * end test reads what it writes back with the Python reader to prove the two agree.
 */

/** Where each table goes inside a curator's directory. */
export const FROG_FILES = {
  metadata: "metadata.json",
  objective: "01_objective.tsv",
  fva: "02_fva.tsv",
  geneDeletion: "03_gene_deletion.tsv",
  reactionDeletion: "04_reaction_deletion.tsv",
} as const;

/** The COMBINE format URI that tells a reader what each file is. */
const FORMATS: Record<string, string> = {
  ".": "omex",
  "manifest.xml": "omex-manifest",
  model: "sbml",
  [FROG_FILES.metadata]: "frog-metadata-version-1",
  [FROG_FILES.objective]: "frog-objective-version-1",
  [FROG_FILES.fva]: "frog-fva-version-1",
  [FROG_FILES.geneDeletion]: "frog-genedeletion-version-1",
  [FROG_FILES.reactionDeletion]: "frog-reactiondeletion-version-1",
};

const uri = (kind: string): string =>
  `http://identifiers.org/combine.specifications/${FORMATS[kind] ?? kind}`;

/** Where a curator's report lives inside the archive. */
export const curatorPath = (curator: string, file: string): string => `./FROG/${curator}/${file}`;

/**
 * A field as the format writes it.
 *
 * A number goes in at full precision - the shortest text that reads back as the same
 * double - because a report is a record of what the solver answered, not of what the page
 * displayed. A value the solver did not give is an empty field, which is what the FROG
 * specification says under "Numeric and special values in TSV files"; a zero would be an
 * answer the solver never gave.
 */
function field(value: Cell | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value);
}

/** One TSV file: a header row and a row per entry, each line ended. */
function tsv(columns: string[], rows: string[][]): string {
  return [columns.join("\t"), ...rows.map((row) => row.join("\t"))].join("\n") + "\n";
}

/**
 * The four tables of a report, keyed by the filename each goes to.
 *
 * `fractionOfOptimum` is the one the flux variability run used, and it is written on every
 * row of that table because the format puts it there: a reader comparing two reports has
 * to know whether they asked the same question.
 */
export function frogTables(
  results: Map<string, Row[]>,
  model: string,
  fractionOfOptimum: number,
  suffix = "",
): Record<string, string> {
  const objective = results.get(`objective${suffix}`) ?? [];
  const id = String(objective[0]?.objective_id ?? "");
  const fraction = String(fractionOfOptimum);

  return {
    [FROG_FILES.objective]: tsv(
      ["model", "objective", "status", "value"],
      objective.map((row) => [
        model,
        field(row["objective_id"]),
        field(row["status"]),
        field(row["value"]),
      ]),
    ),
    [FROG_FILES.fva]: tsv(
      [
        "model",
        "objective",
        "reaction",
        "flux",
        "status",
        "minimum",
        "maximum",
        "fraction_optimum",
      ],
      (results.get(`fva${suffix}`) ?? []).map((row) => [
        model,
        id,
        field(row["reaction"]),
        field(row["flux"]),
        field(row["status"]),
        field(row["minimum"]),
        field(row["maximum"]),
        fraction,
      ]),
    ),
    [FROG_FILES.geneDeletion]: tsv(
      ["model", "objective", "gene", "status", "value"],
      (results.get(`geneDeletion${suffix}`) ?? []).map((row) => [
        model,
        id,
        field(row["id"]),
        field(row["status"]),
        field(row["value"]),
      ]),
    ),
    [FROG_FILES.reactionDeletion]: tsv(
      ["model", "objective", "reaction", "status", "value"],
      (results.get(`reactionDeletion${suffix}`) ?? []).map((row) => [
        model,
        id,
        field(row["id"]),
        field(row["status"]),
        field(row["value"]),
      ]),
    ),
  };
}

/** What a report says about itself. */
export type Provenance = {
  model: string;
  md5: string;
  sha256?: string;
  date: string;
  /** The engine's version, when the page knows it. */
  engine?: string;
  /** Appended to the report's id, to tell two arithmetics apart. */
  curator?: string;
  /** Which arithmetic the engine solved in, named as the solver. */
  arithmetic?: string;
};

/**
 * `metadata.json` for one report.
 *
 * Optional properties are left out rather than written as null, which is what the FROG
 * metadata schema asks for and what the Python writer does. The id carries the `_tsv`
 * suffix the format uses for a report held as TSV files, so that a report written as JSON
 * and the same report written as tables do not collide under one id.
 */
export function metadataFor(provenance: Provenance): string {
  const curator = provenance.curator ?? "fbc-core";
  const engine = provenance.engine ?? ENGINE_VERSION;
  const written: Record<string, unknown> = {
    frog_version: "0.0.2",
    model_filename: provenance.model,
    model_md5: provenance.md5,
    model_sha256: provenance.sha256,
    frog_id: `${curator}_tsv`,
    frog_date: provenance.date,
    software: {
      frog: { name: "fbc_curation", version: APP_VERSION, url: DOI_URL },
      "fbc-core": { name: "fbc-core", version: engine, url: ENGINE_URL },
      // The solver is the engine's, and the arithmetic is the question it was asked, so
      // naming both is what tells two reports of one model apart.
      solver: { name: `fbc-core ${provenance.arithmetic ?? "float"}`, version: engine },
    },
    environment: environment(),
  };
  return JSON.stringify(
    Object.fromEntries(Object.entries(written).filter(([, value]) => value !== undefined)),
    null,
    2,
  );
}

/** Where the report was computed, as far as a browser will say. */
function environment(): string {
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return agent === "" ? "browser" : `browser, ${agent}`;
}

/** One manifest line. */
const content = (location: string, kind: string, master = false): string =>
  `  <content location="${location}" format="${uri(kind)}" master="${master}" />`;

/**
 * The COMBINE manifest.
 *
 * A reader finds a FROG report by the `format` on each entry and never by the directory it
 * sits in, so a file declared with the wrong URI, or left out of the manifest, is a file
 * the reader does not see however correct its contents are.
 */
export function manifestFor(model: string, curators: string[]): string {
  const lines = [
    content(".", "."),
    content("./manifest.xml", "manifest.xml"),
    content(`./${model}`, "model", true),
  ];
  for (const curator of curators) {
    for (const file of [
      FROG_FILES.metadata,
      FROG_FILES.objective,
      FROG_FILES.fva,
      FROG_FILES.reactionDeletion,
      FROG_FILES.geneDeletion,
    ]) {
      lines.push(content(curatorPath(curator, file), file));
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<omexManifest xmlns="http://identifiers.org/combine.specifications/omex-manifest">',
    ...lines,
    "</omexManifest>",
    "",
  ].join("\n");
}
