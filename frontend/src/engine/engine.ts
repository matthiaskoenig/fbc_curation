// The only file in the page that calls the WebAssembly module. An eslint rule keeps it that
// way: the design makes the page a thin layer over fbc-core, so the format, the tolerances
// and the column orders stay in Rust and nothing here reformats a number.

import { FbcCoreError, load } from "fbc-core";
// Vite copies the module into the build and gives back the URL it is served at, so the
// page fetches it from its own origin rather than from a CDN.
import wasmUrl from "fbc-core/fbc_core.wasm?url";

import type { Column } from "../types/table";

/** The four tables a FROG run produces. */
export type TableName = "objective" | "fva" | "reactionDeletion" | "geneDeletion";

/**
 * How the module does its arithmetic.
 *
 * `float` is floating point, which is what a FROG report is normally produced in and what
 * every other implementation uses. `exact` is rational arithmetic: the same answers without
 * rounding, and far slower, which is worth it when a value sits on a tolerance.
 */
export type Arithmetic = "float" | "exact";

/** What a cell can hold. `null` is a value the module had none of, never a zero. */
export type Cell = string | number | null;

/** One row, as the module serialised it. The page does not add to it or rename anything. */
export type Row = Record<string, Cell>;

/**
 * What a model holds, as the engine reports it.
 *
 * The lists are in document order, which is the order the tables come back in, so a piece of
 * a list is a piece of a table and the answers rejoin by position. Counting them is how the
 * page knows the size of a run before running any of it.
 */
export type ModelShape = {
  /** The rows of the variability and reaction deletion tables. */
  reactions: string[];
  /** The rows of the gene deletion table. */
  genes: string[];
  /** The rows of the objective table. */
  objectives: string[];
  /** The objective the model declares active. */
  activeObjective: string;
  /** How many species carry a steady-state row: the problem's own size. */
  species: number;
};

/** A model analysed a table, or a piece of a table, at a time. */
export type Engine = {
  /** What the model holds. One read of the document and no linear programme. */
  describe(modelText: string): Promise<ModelShape>;
  /**
   * One table, or the rows of it named by `subset`.
   *
   * A subset is how a table is split across workers. The objective table takes none: it has
   * a row per objective, which is almost always one.
   */
  run(
    table: TableName,
    modelText: string,
    mode?: Arithmetic,
    subset?: readonly string[],
  ): Promise<Row[]>;
};

/** Anything the module refused, carrying the module's own words for why. */
export class EngineError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "EngineError";
  }
}

/**
 * The columns each table's rows carry.
 *
 * These are the shapes the module's current ABI returns, not the FROG format's. The four
 * individual requests answer with reduced rows: `fva` omits the model, the objective and the
 * fraction of the optimum, the deletion requests name their subject `id`, and the objective
 * request answers with `objective_id`. The page shows what it is given. Filling in the
 * missing columns would be the page learning the format, which is the design's anti-goal, and
 * the second milestone gets whole reports from the module instead.
 */
export const COLUMNS: Record<TableName, Column[]> = {
  objective: [
    { key: "objective_id", label: "objective", numeric: false },
    { key: "status", label: "status", numeric: false },
    { key: "value", label: "value", numeric: true },
  ],
  fva: [
    { key: "reaction", label: "reaction", numeric: false },
    { key: "flux", label: "flux", numeric: true },
    { key: "status", label: "status", numeric: false },
    { key: "minimum", label: "minimum", numeric: true },
    { key: "maximum", label: "maximum", numeric: true },
    // Drawn on one scale for the whole table: a range drawn to its own width says nothing
    // about how it compares with the row above it, which is what this table is read for.
    {
      key: "minimum",
      id: "range",
      to: "maximum",
      label: "range (log scale)",
      numeric: true,
      render: "range",
    },
  ],
  reactionDeletion: [
    { key: "id", label: "reaction", numeric: false },
    { key: "status", label: "status", numeric: false },
    { key: "value", label: "value", numeric: true },
    // Against the objective's optimum, so a lethal deletion is visible at a glance.
    {
      key: "value",
      id: "relative",
      label: "relative to optimum",
      numeric: true,
      render: "fraction",
    },
  ],
  geneDeletion: [
    { key: "id", label: "gene", numeric: false },
    { key: "status", label: "status", numeric: false },
    { key: "value", label: "value", numeric: true },
    {
      key: "value",
      id: "relative",
      label: "relative to optimum",
      numeric: true,
      render: "fraction",
    },
  ],
};

/**
 * What the module's wrapper is asked, per table.
 *
 * A subset left absent covers the whole table, which is what the objective asks for and what
 * a run with one worker and no sharding asks for. The three large tables take a list of the
 * rows they are to answer, which is how a table is split across workers.
 */
type Algorithms = Awaited<ReturnType<typeof load>>;

const CALLS: Record<
  TableName,
  (
    algorithms: Algorithms,
    modelText: string,
    mode: Arithmetic,
    subset?: readonly string[],
  ) => Promise<unknown>
> = {
  // The objective table has a row per objective and is not split: there is normally one.
  objective: (algorithms, modelText, mode) => algorithms.fba(modelText, { mode }),
  fva: (algorithms, modelText, mode, subset) =>
    algorithms.fva(modelText, { mode, reactions: subset === undefined ? null : [...subset] }),
  reactionDeletion: (algorithms, modelText, mode, subset) =>
    algorithms.reactionDeletion(modelText, {
      mode,
      reactions: subset === undefined ? null : [...subset],
    }),
  geneDeletion: (algorithms, modelText, mode, subset) =>
    algorithms.geneDeletion(modelText, {
      mode,
      genes: subset === undefined ? null : [...subset],
    }),
};

/** Where the module is served from in a build. Exported so a worker need not know. */
export const WASM_URL: string = wasmUrl;

/**
 * Instantiates the module once and answers table requests against it.
 *
 * @param wasm the module, its bytes, or where to fetch it from; by default the copy Vite put
 *   in the build. The wrapper falls back from a streaming compile to the bytes, so a host
 *   serving the wrong MIME type still works.
 */
export async function createEngine(
  wasm: BufferSource | WebAssembly.Module | Response | URL | string = WASM_URL,
): Promise<Engine> {
  let algorithms: Algorithms;
  try {
    algorithms = await load(wasm);
  } catch (cause) {
    throw new EngineError(reasonOf(cause), { cause });
  }

  return {
    async describe(modelText) {
      try {
        const described = await algorithms.describe(modelText);
        return {
          reactions: described.reactions,
          genes: described.genes,
          objectives: described.objectives,
          activeObjective: described.active_objective,
          species: described.species,
        };
      } catch (cause) {
        throw new EngineError(reasonOf(cause), { cause });
      }
    },

    async run(table, modelText, mode = "float", subset) {
      try {
        return (await CALLS[table](algorithms, modelText, mode, subset)) as Row[];
      } catch (cause) {
        throw new EngineError(reasonOf(cause), { cause });
      }
    },
  };
}

/** The module's own message where there is one, so a refusal says what is actually wrong. */
function reasonOf(cause: unknown): string {
  if (cause instanceof FbcCoreError || cause instanceof Error) {
    return cause.message;
  }
  return String(cause);
}
