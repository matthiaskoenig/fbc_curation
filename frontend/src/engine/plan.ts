import type { Arithmetic, ModelShape, TableName } from "./engine";

/** What a visitor can ask for: one arithmetic, or both so the two can be held side by side. */
export type ArithmeticChoice = Arithmetic | "both";

/** One unit of work for one worker: a table, or a contiguous piece of one. */
export type RunTask = {
  /** Unique across the run, so the pool and the page can tell one piece from another. */
  id: string;
  /** The key the finished table lands under, which several pieces share. */
  resultId: string;
  table: TableName;
  /** The arithmetic the module solves this piece in. */
  mode: Arithmetic;
  /** Its position among its table's pieces, so the answers rejoin in document order. */
  shard: number;
  /** How many rows it will answer. Known before the run, which is what makes an estimate. */
  rows: number;
  /**
   * The rows it covers, by name. Absent means the whole table, which is what the objective
   * asks for.
   */
  subset?: string[];
};

/**
 * The fewest rows worth asking for in one call.
 *
 * Every call re-reads the document, because the module takes text and holds no parsed model
 * (fbc-core#7). Measured in wasm, that read costs about as much as one row of the variability
 * table on a genome scale model - 79 ms against 77 ms on iCGB21FR - so a piece of a few dozen
 * rows pays a few percent for being a piece, while a piece of one row would pay half.
 */
const MIN_ROWS = 16;

/**
 * How many pieces each worker is given, on average.
 *
 * One piece per worker would mean the run ends when the slowest piece ends, and a bar that
 * moved four times. Several pieces each let a worker that drew easy rows take more work, and
 * give the estimate something to measure early.
 */
const SHARDS_PER_WORKER = 4;

/** The tables that are split, with the list each one has a row per. */
const SPLIT: { table: TableName; rowsOf: (shape: ModelShape) => string[] }[] = [
  { table: "fva", rowsOf: (shape) => shape.reactions },
  { table: "reactionDeletion", rowsOf: (shape) => shape.reactions },
  { table: "geneDeletion", rowsOf: (shape) => shape.genes },
];

/** How many rows one call should cover, given how many there are and how many workers. */
export function chunkSize(rows: number, workers: number): number {
  const even = Math.ceil(rows / Math.max(1, workers * SHARDS_PER_WORKER));
  return Math.max(MIN_ROWS, even);
}

/** The key a table's finished rows land under. */
function resultId(table: TableName, mode: Arithmetic): string {
  // The float run keeps the bare table name, so a result map is keyed the way it was before
  // an arithmetic could be chosen and nothing downstream has to special-case it.
  return mode === "float" ? table : `${table}:${mode}`;
}

/**
 * The work a run consists of.
 *
 * The objective comes first because it is the cheapest and the one that fails when a model
 * has no usable objective: a visitor learns that in a second rather than after the
 * variability analysis has run. It is never split: it has a row per objective, and models
 * have one.
 *
 * The other three are split into pieces and the pieces are interleaved, table by table, so
 * that every table has finished a piece within the first round of work. That is what the
 * estimate is built from: a table's own measured rate, rather than a guess carried over from
 * a different table whose rows cost something else.
 *
 * `shape` left out plans one call per table, which is what a caller with no description of
 * the model can ask for and what the tests of the pool use.
 */
export function planFor(
  choice: ArithmeticChoice = "float",
  shape?: ModelShape,
  workers = 1,
): RunTask[] {
  const modes: Arithmetic[] = choice === "both" ? ["float", "exact"] : [choice];

  return modes.flatMap((mode) => {
    const objective: RunTask = {
      id: resultId("objective", mode),
      resultId: resultId("objective", mode),
      table: "objective",
      mode,
      shard: 0,
      rows: shape?.objectives.length ?? 1,
    };

    const perTable = SPLIT.map(({ table, rowsOf }) => {
      const id = resultId(table, mode);
      if (shape === undefined) {
        return [{ id, resultId: id, table, mode, shard: 0, rows: 0 }];
      }
      const rows = rowsOf(shape);
      const size = chunkSize(rows.length, workers);
      const pieces: RunTask[] = [];
      for (let at = 0; at < rows.length; at += size) {
        const subset = rows.slice(at, at + size);
        pieces.push({
          id: `${id}#${pieces.length}`,
          resultId: id,
          table,
          mode,
          shard: pieces.length,
          rows: subset.length,
          subset,
        });
      }
      // A table with no rows at all still asks once, so the run produces an empty table
      // rather than no table: a model with no gene products has an empty gene deletion
      // table, and that is a row of the report, not a gap in it.
      if (pieces.length === 0) {
        pieces.push({ id: `${id}#0`, resultId: id, table, mode, shard: 0, rows: 0, subset: [] });
      }
      return pieces;
    });

    return [objective, ...interleave(perTable)];
  });
}

/** One from each list in turn, until all are empty. */
function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let at = 0; at < longest; at += 1) {
    for (const list of lists) {
      const item = list[at];
      if (item !== undefined) {
        out.push(item);
      }
    }
  }
  return out;
}

/** How many rows each finished table will have, by the key it lands under. */
export function rowsPlanned(tasks: RunTask[]): Record<string, number> {
  const total: Record<string, number> = {};
  for (const task of tasks) {
    total[task.resultId] = (total[task.resultId] ?? 0) + task.rows;
  }
  return total;
}
