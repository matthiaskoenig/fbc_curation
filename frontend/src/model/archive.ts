// What the page has to say to the engine about an archive, and what it makes of the answer.
//
// The archive itself - the zip, the manifest, the format URIs, the filenames, the TSV, the
// digests, the spelling of every number - is the engine's, and none of it is here. What is
// here is the one thing the engine does not settle: its four single-table requests answer
// with shorter rows than its reports carry, so a report going in has to be widened and one
// coming out has to be narrowed. That is column naming, and it is written out once.

import type { ArchiveContents, ArchiveToWrite, Cell, Row, TableName } from "../engine/engine";
import {
  APP_VERSION,
  DOI_URL,
  ENGINE_SOLVER,
  ENGINE_SOLVER_VERSION,
  ENGINE_URL,
  ENGINE_VERSION,
} from "../build";

/** One report to write: which of the run's results go in it, and what to call it. */
export type ReportSpec = {
  /**
   * The directory the report goes in, and the name its id is built from. Two arithmetics of
   * one run are two reports, and this is what tells them apart.
   */
  curator: string;
  /** What the result keys for this report's tables end with, as `planFor` builds them. */
  suffix: string;
};

/** Everything an archive is written from, in the page's own terms. */
export type ArchiveRequest = {
  model: string;
  filename: string;
  results: Map<string, Row[]>;
  reports: ReportSpec[];
  fractionOfOptimum: number;
  /** The day the report was made. Taken from the clock unless a caller pins it. */
  date?: string;
};

/** A report found inside an archive, with its rows keyed as the engine's requests key them. */
export type FoundReport = {
  /** The report's own id, which is what tells two reports of one model apart. */
  curator: string;
  /** The model file the report says it is about. */
  model: string;
  tables: Record<TableName, Row[]>;
};

/** Where the solver is published. */
const SOLVER_URL = "https://crates.io/crates/feasible";

/** A field a row may not carry, as a cell. `noUncheckedIndexedAccess` makes this explicit. */
const cell = (value: Cell | undefined): Cell => value ?? null;

/** Today, as the metadata schema writes a date. */
const today = (): string => new Date().toISOString().slice(0, 10);

/** Where the report was computed, as far as a browser will say. */
function environment(): string {
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return agent === "" ? "browser" : `browser, ${agent}`;
}

/**
 * What a report records about what made it.
 *
 * The model's name and its digests are not here at all. The archive takes them from the
 * document it is actually carrying, which is what stops a report describing a different file
 * than the one beside it, and since fbc-core 0.1.5 it no longer asks a caller for the fields
 * it goes on to replace.
 */
function provenance(curator: string, date: string): Record<string, unknown> {
  return {
    frog_version: "0.0.2",
    frog_id: curator,
    frog_date: date,
    software: {
      frog: { name: "fbc_curation", version: APP_VERSION, url: DOI_URL },
      "fbc-core": { name: "fbc-core", version: ENGINE_VERSION, url: ENGINE_URL },
      // The solver compiled into the engine, as the engine names it: the same record the
      // Python curator writes, so a report says the same thing wherever it was computed.
      solver: { name: ENGINE_SOLVER, version: ENGINE_SOLVER_VERSION, url: SOLVER_URL },
    },
    environment: environment(),
  };
}

/**
 * The run's rows, widened to the rows a report carries.
 *
 * A single-table request answers only about what it was asked: the variability request names
 * a reaction, the deletion requests name their subject `id`, and neither repeats the model or
 * the objective, because the caller already knew both. A report is read on its own, so it
 * repeats them in every row. The archive fills in the model itself; the objective and the
 * fraction of the optimum are this run's, so they are filled in here.
 */
function widen(rows: Row[], table: TableName, objective: string, fraction: number): Row[] {
  return rows.map((row): Row => {
    switch (table) {
      case "objective":
        return {
          model: "",
          objective: cell(row["objective_id"]),
          status: cell(row["status"]),
          value: cell(row["value"]),
        };
      case "fva":
        return {
          model: "",
          objective,
          reaction: cell(row["reaction"]),
          flux: cell(row["flux"]),
          status: cell(row["status"]),
          minimum: cell(row["minimum"]),
          maximum: cell(row["maximum"]),
          fraction_optimum: fraction,
        };
      case "geneDeletion":
        return {
          model: "",
          objective,
          gene: cell(row["id"]),
          status: cell(row["status"]),
          value: cell(row["value"]),
        };
      case "reactionDeletion":
        return {
          model: "",
          objective,
          reaction: cell(row["id"]),
          status: cell(row["status"]),
          value: cell(row["value"]),
        };
    }
  });
}

/** The inverse: a report's rows, narrowed to the shape the run's own tables have. */
function narrow(rows: Row[], table: TableName): Row[] {
  return rows.map((row): Row => {
    switch (table) {
      case "objective":
        return {
          objective_id: cell(row["objective"]),
          status: cell(row["status"]),
          value: cell(row["value"]),
        };
      case "fva":
        return {
          reaction: cell(row["reaction"]),
          flux: cell(row["flux"]),
          status: cell(row["status"]),
          minimum: cell(row["minimum"]),
          maximum: cell(row["maximum"]),
        };
      case "geneDeletion":
        return { id: cell(row["gene"]), status: cell(row["status"]), value: cell(row["value"]) };
      case "reactionDeletion":
        return {
          id: cell(row["reaction"]),
          status: cell(row["status"]),
          value: cell(row["value"]),
        };
    }
  });
}

/** The objective the run was about, as the objective table names it. */
function objectiveOf(results: Map<string, Row[]>, suffix: string): string {
  const row = results.get(`objective${suffix}`)?.[0];
  const named = row?.["objective_id"];
  return typeof named === "string" ? named : "";
}

/** What to hand the engine, built from what the run produced. */
export function archiveToWrite(request: ArchiveRequest): ArchiveToWrite {
  const date = request.date ?? today();
  return {
    filename: request.filename,
    model: request.model,
    reports: request.reports.map((report) => {
      const objective = objectiveOf(request.results, report.suffix);
      const rows = (table: TableName, key: string): Row[] =>
        widen(
          request.results.get(`${key}${report.suffix}`) ?? [],
          table,
          objective,
          request.fractionOfOptimum,
        );
      return {
        key: report.curator,
        metadata: provenance(report.curator, date),
        objective: rows("objective", "objective"),
        fva: rows("fva", "fva"),
        reaction_deletion: rows("reactionDeletion", "reactionDeletion"),
        gene_deletion: rows("geneDeletion", "geneDeletion"),
      };
    }),
  };
}

/** What the page makes of an archive the engine has read. */
export function reportsIn(contents: ArchiveContents): FoundReport[] {
  return contents.reports.map((found) => ({
    curator: found.report.metadata.frog_id ?? found.key,
    model: found.report.metadata.model_filename ?? "",
    tables: {
      objective: narrow(found.report.objective, "objective"),
      fva: narrow(found.report.fva, "fva"),
      geneDeletion: narrow(found.report.gene_deletion, "geneDeletion"),
      reactionDeletion: narrow(found.report.reaction_deletion, "reactionDeletion"),
    },
  }));
}
