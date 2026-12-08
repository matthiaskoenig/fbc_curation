import type { TableName } from "./engine";

/** One unit of work for one worker. */
export type RunTask = {
  /** What the pool's result map is keyed by. */
  id: string;
  table: TableName;
};

/**
 * The work a run consists of.
 *
 * The objective comes first because it is the cheapest and the one that fails when a model
 * has no usable objective: a visitor learns that in a second rather than after the variability
 * analysis has run.
 *
 * In this milestone a task's id is its table's name, so a result map is keyed by table. The
 * id stays its own field because sharding a table across workers will need many ids per
 * table, and that is a change to this function rather than to the pool.
 */
export function planFor(): RunTask[] {
  const tables: TableName[] = ["objective", "fva", "reactionDeletion", "geneDeletion"];
  return tables.map((table) => ({ id: table, table }));
}
