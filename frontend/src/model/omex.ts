import { unzipSync, zipSync } from "fflate";
import { md5, sha256 } from "hash-wasm";

import type { Arithmetic, Row, TableName } from "../engine/engine";
import { FROG_FILES, frogTables, manifestFor, metadataFor } from "./frog";

/**
 * Reading and writing a FROG report as a COMBINE archive, in the page.
 *
 * An archive is a plain zip whose `manifest.xml` says what each file is. A reader finds a
 * FROG report by those format URIs and never by the directory a file sits in, so this
 * module reads the manifest first and the files second - the same rule
 * `fbc_curation.frog.read_reports_from_omex` follows, which is what lets a report written
 * here be read by `runfrog` and the other way round.
 */

const MANIFEST = "manifest.xml";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** One report to put in an archive: which engine answers go in it, and what to call it. */
export type ReportSpec = {
  /** The directory the report goes in, and the name its id is built from. */
  curator: string;
  arithmetic: Arithmetic;
  /** What the result keys for this report's tables end with, as `planFor` builds them. */
  suffix: string;
};

/** Everything an archive is written from. */
export type ArchiveSpec = {
  model: string;
  filename: string;
  results: Map<string, Row[]>;
  reports: ReportSpec[];
  fractionOfOptimum: number;
  /** The day the report was made. Taken from the clock unless a caller pins it. */
  date?: string;
};

/** Today, as the metadata schema writes a date. */
const today = (): string => new Date().toISOString().slice(0, 10);

/**
 * A FROG archive: the model, a manifest, and one directory of tables per report.
 *
 * Both digests of the model go in the metadata, because a report is about one exact file
 * and a reader has to be able to say whether the model it holds is that file.
 */
export async function writeArchive(spec: ArchiveSpec): Promise<Uint8Array> {
  const model = encoder.encode(spec.model);
  const [digestMd5, digestSha256] = await Promise.all([md5(model), sha256(model)]);
  const date = spec.date ?? today();

  const files: Record<string, Uint8Array> = {
    [MANIFEST]: encoder.encode(
      manifestFor(
        spec.filename,
        spec.reports.map((report) => report.curator),
      ),
    ),
    [spec.filename]: model,
  };

  for (const report of spec.reports) {
    const tables = frogTables(spec.results, spec.filename, spec.fractionOfOptimum, report.suffix);
    for (const [file, text] of Object.entries(tables)) {
      files[`FROG/${report.curator}/${file}`] = encoder.encode(text);
    }
    files[`FROG/${report.curator}/${FROG_FILES.metadata}`] = encoder.encode(
      metadataFor({
        model: spec.filename,
        md5: digestMd5,
        sha256: digestSha256,
        date,
        curator: report.curator,
        arithmetic: report.arithmetic,
      }),
    );
  }

  return zipSync(files, { level: 6 });
}

/** A report found inside an archive, with its rows keyed as the engine keys them. */
export type FoundReport = {
  /** The report's own id, which is what tells two reports of one model apart. */
  curator: string;
  /** The model file the report says it is about. */
  model: string;
  tables: Record<TableName, Row[]>;
};

/** The format URI a manifest entry carries, by the kind of file it is. */
const FORMAT = (kind: string): string => `http://identifiers.org/combine.specifications/${kind}`;

/** Each manifest entry: where the file is and what the manifest says it is. */
function manifestEntries(
  files: Record<string, Uint8Array>,
): { location: string; format: string }[] {
  const manifest = files[MANIFEST];
  if (manifest === undefined) {
    return [];
  }
  const entries: { location: string; format: string }[] = [];
  const pattern = /<content\s+[^>]*?\/?>/gu;
  for (const [tag] of decoder.decode(manifest).matchAll(pattern)) {
    const location = /location\s*=\s*"([^"]*)"/u.exec(tag)?.[1];
    const format = /format\s*=\s*"([^"]*)"/u.exec(tag)?.[1];
    if (location !== undefined && format !== undefined) {
      entries.push({ location, format });
    }
  }
  return entries;
}

/** A manifest location as a zip entry name: `./FROG/x/y.tsv` is stored as `FROG/x/y.tsv`. */
const asEntry = (location: string): string => location.replace(/^\.\//u, "");

/**
 * Every FROG report an archive holds.
 *
 * Found through the manifest's `frog-metadata-version-1` entries, because that is how the
 * format says a report is found: the four tables are read from the directory that metadata
 * sits in, by the filenames the format fixes. A directory full of correct tables with no
 * manifest entry is not a report, here or in `runfrog`.
 */
export function readFrogReports(archive: Uint8Array): FoundReport[] {
  const files = unzipSync(archive);
  const reports: FoundReport[] = [];

  for (const entry of manifestEntries(files)) {
    if (entry.format !== FORMAT("frog-metadata-version-1")) {
      continue;
    }
    const path = asEntry(entry.location);
    const directory = path.slice(0, path.lastIndexOf("/") + 1);
    const metadata = files[path];
    if (metadata === undefined) {
      continue;
    }
    const described = JSON.parse(decoder.decode(metadata)) as {
      frog_id?: string;
      model_filename?: string;
    };
    const tables = readTables(files, directory);
    if (tables === null) {
      continue;
    }
    reports.push({
      curator: described.frog_id ?? entry.location,
      model: described.model_filename ?? "",
      tables,
    });
  }
  return reports;
}

/** Which file each table is read from, and which engine keys its columns map to. */
const TABLES: { table: TableName; file: string; keys: Record<string, string> }[] = [
  { table: "objective", file: FROG_FILES.objective, keys: { objective: "objective_id" } },
  { table: "fva", file: FROG_FILES.fva, keys: {} },
  { table: "geneDeletion", file: FROG_FILES.geneDeletion, keys: { gene: "id" } },
  { table: "reactionDeletion", file: FROG_FILES.reactionDeletion, keys: { reaction: "id" } },
];

/** Columns the format carries that the page's own tables do not. */
const DROPPED = new Set(["model", "fraction_optimum"]);

/** Columns whose values are numbers, so an empty field reads back as no value. */
const NUMERIC = new Set(["value", "flux", "minimum", "maximum"]);

/** The four tables of one report, or null when the directory is missing one. */
function readTables(
  files: Record<string, Uint8Array>,
  directory: string,
): Record<TableName, Row[]> | null {
  const tables = {} as Record<TableName, Row[]>;
  for (const { table, file, keys } of TABLES) {
    const content = files[`${directory}${file}`];
    if (content === undefined) {
      return null;
    }
    tables[table] = parseTsv(decoder.decode(content), keys, table);
  }
  return tables;
}

/**
 * One TSV file as rows the page can compare.
 *
 * The objective column is dropped from the tables that carry it only to say which
 * objective they belong to; `model` and `fraction_optimum` go the same way. What is left
 * is keyed as the engine keys it, so a report read from an archive and one the page just
 * computed are the same shape and can be held against each other.
 */
function parseTsv(text: string, keys: Record<string, string>, table: TableName): Row[] {
  const lines = text.split("\n").filter((line) => line !== "");
  const header = lines[0]?.split("\t") ?? [];
  return lines.slice(1).map((line) => {
    const fields = line.split("\t");
    const row: Row = {};
    header.forEach((column, index) => {
      // Only the objective table keeps the objective's identifier; elsewhere it repeats
      // what the report as a whole already says.
      if (DROPPED.has(column) || (column === "objective" && table !== "objective")) {
        return;
      }
      const value = fields[index] ?? "";
      const key = keys[column] ?? column;
      row[key] = NUMERIC.has(column) ? (value === "" ? null : Number(value)) : value;
    });
    return row;
  });
}

/** The model an archive carries, found through the manifest's SBML entry. */
export function modelIn(archive: Uint8Array): { filename: string; text: string } | null {
  const files = unzipSync(archive);
  for (const entry of manifestEntries(files)) {
    if (entry.format !== FORMAT("sbml")) {
      continue;
    }
    const path = asEntry(entry.location);
    const content = files[path];
    if (content !== undefined) {
      return { filename: path.slice(path.lastIndexOf("/") + 1), text: decoder.decode(content) };
    }
  }
  return null;
}
