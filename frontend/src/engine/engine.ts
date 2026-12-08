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

/** What a cell can hold. `null` is a value the module had none of, never a zero. */
export type Cell = string | number | null;

/** One row, as the module serialised it. The page does not add to it or rename anything. */
export type Row = Record<string, Cell>;

/** A model analysed one whole table at a time. */
export type Engine = {
  run(table: TableName, modelText: string): Promise<Row[]>;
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
  ],
  reactionDeletion: [
    { key: "id", label: "reaction", numeric: false },
    { key: "status", label: "status", numeric: false },
    { key: "value", label: "value", numeric: true },
  ],
  geneDeletion: [
    { key: "id", label: "gene", numeric: false },
    { key: "status", label: "status", numeric: false },
    { key: "value", label: "value", numeric: true },
  ],
};

/** What the module's wrapper is asked, per table. The subsets are left absent, so each call
 * covers the whole model: the first milestone runs a table at a time, because sharding needs
 * a parsed model handle the module does not offer yet (fbc-core#7). */
type Algorithms = Awaited<ReturnType<typeof load>>;

const CALLS: Record<TableName, (algorithms: Algorithms, modelText: string) => Promise<unknown>> = {
  objective: (algorithms, modelText) => algorithms.fba(modelText),
  fva: (algorithms, modelText) => algorithms.fva(modelText),
  reactionDeletion: (algorithms, modelText) => algorithms.reactionDeletion(modelText),
  geneDeletion: (algorithms, modelText) => algorithms.geneDeletion(modelText),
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
    async run(table, modelText) {
      try {
        return (await CALLS[table](algorithms, modelText)) as Row[];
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
