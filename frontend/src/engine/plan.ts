import type { Arithmetic, TableName } from "./engine";

/** What a visitor can ask for: one arithmetic, or both so the two can be held side by side. */
export type ArithmeticChoice = Arithmetic | "both";

/** One unit of work for one worker. */
export type RunTask = {
  /** What the pool's result map is keyed by. */
  id: string;
  table: TableName;
  /** The arithmetic the module solves this table in. */
  mode: Arithmetic;
};

/**
 * The work a run consists of.
 *
 * The objective comes first because it is the cheapest and the one that fails when a model
 * has no usable objective: a visitor learns that in a second rather than after the variability
 * analysis has run.
 *
 * A task's id is its table's name, and its arithmetic when that is not the floating point
 * one, so a run in both arithmetics keeps the two apart in one result map. The id stays its
 * own field because sharding a table across workers will need many ids per table, and that
 * is a change to this function rather than to the pool.
 */
export function planFor(choice: ArithmeticChoice = "float"): RunTask[] {
  const tables: TableName[] = ["objective", "fva", "reactionDeletion", "geneDeletion"];
  const modes: Arithmetic[] = choice === "both" ? ["float", "exact"] : [choice];
  return modes.flatMap((mode) =>
    tables.map((table) => ({
      // The float run keeps the bare table name, so a result map is keyed the way it was
      // before an arithmetic could be chosen and nothing downstream has to special-case it.
      id: mode === "float" ? table : `${table}:${mode}`,
      table,
      mode,
    })),
  );
}
