import type { Tab } from "../components/TableTabs.vue";
import { COLUMNS, type Arithmetic, type Row, type TableName } from "../engine/engine";
import { type Comparison, compareTables } from "../model/compare";
import { tableFilename } from "../model/tsv";
import type { TableProgress } from "../stores/run";

/** What each table is called on the page. The keys are the module's, these are the reader's. */
const LABELS: Record<TableName, string> = {
  objective: "Objective",
  fva: "Flux variability",
  reactionDeletion: "Reaction deletion",
  geneDeletion: "Gene deletion",
};

/** The order the tables are shown in, which is the order they are computed in. */
const ORDER: TableName[] = ["objective", "fva", "reactionDeletion", "geneDeletion"];

/** The tables whose values are drawn against the objective's optimum. */
const AGAINST_OPTIMUM: TableName[] = ["reactionDeletion", "geneDeletion"];

/** How a task is keyed in the result map: the table, and the arithmetic when it is exact. */
const taskId = (table: TableName, mode: Arithmetic): string =>
  mode === "float" ? table : `${table}:${mode}`;

/**
 * The arithmetics this run produced, floating point first.
 *
 * Read from the tasks rather than from the setting, so what is offered is what actually
 * ran: changing the setting after a run must not promise a table the run never computed.
 */
export function arithmeticsIn(tables: Record<string, TableProgress>): Arithmetic[] {
  const seen = new Set(Object.values(tables).map((progress) => progress.mode));
  return (["float", "exact"] as Arithmetic[]).filter((mode) => seen.has(mode));
}

/**
 * One tab per table, showing the arithmetic that is selected.
 *
 * One tab per table and not one per task: a run in both arithmetics answers the same four
 * questions twice, and eight tabs make a reader hunt for the pair that belong together
 * instead of switching between two answers to one question.
 */
export function tabsFor(
  tables: Record<string, TableProgress>,
  results: Map<string, Row[]>,
  mode: Arithmetic,
  optimum?: number,
  model = "model.xml",
): Tab[] {
  return ORDER.filter((table) => taskId(table, mode) in tables).map((table) => {
    const id = taskId(table, mode);
    return {
      key: table,
      label: LABELS[table],
      rows: results.get(id) ?? null,
      columns: COLUMNS[table],
      reference: AGAINST_OPTIMUM.includes(table) ? optimum : undefined,
      filename: tableFilename(model, table, mode),
      pending:
        tables[id]?.state === "running"
          ? "Computing this table."
          : "Waiting for the tables before it.",
    };
  });
}

/** What comparing one table of two arithmetics found, and whether it could be done yet. */
export type TableComparison = Comparison & {
  table: TableName;
  label: string;
  columns: (typeof COLUMNS)[TableName];
  /** False while either side is still being computed: there is nothing to compare yet. */
  ready: boolean;
};

/** What comparing a whole run of two arithmetics found. */
export type RunComparison = {
  left: Arithmetic;
  right: Arithmetic;
  tables: TableComparison[];
  /**
   * True when every table agrees, false as soon as one does not, null while nothing has
   * been found and some table has still to be computed.
   */
  agree: boolean | null;
};

/**
 * The two arithmetics of one run, told apart.
 *
 * Null when the run used one arithmetic: there is nothing to compare a table with. The
 * tolerances are the FROG specification's, and the comparison is of two tables this page
 * computed from one model rather than of two reports read from archives - that verdict
 * belongs to the engine and arrives with fbc-core issue 6.
 */
export function comparisonFor(
  tables: Record<string, TableProgress>,
  results: Map<string, Row[]>,
): RunComparison | null {
  const modes = arithmeticsIn(tables);
  if (modes.length < 2) {
    return null;
  }
  const [left, right] = modes as [Arithmetic, Arithmetic];
  const compared = ORDER.filter(
    (table) => taskId(table, left) in tables && taskId(table, right) in tables,
  ).map((table) => {
    const a = results.get(taskId(table, left));
    const b = results.get(taskId(table, right));
    const ready = a !== undefined && b !== undefined;
    const outcome = ready
      ? compareTables(a, b, COLUMNS[table])
      : { compared: 0, differences: [], agree: true };
    return { table, label: LABELS[table], columns: COLUMNS[table], ready, ...outcome };
  });

  return {
    left,
    right,
    tables: compared,
    // A difference already found is the answer, whatever is still running: waiting for the
    // rest before saying so would hide what a reader is waiting for. Null is reserved for
    // "nothing found yet, and not every table has been looked at".
    agree: compared.some((table) => table.ready && !table.agree)
      ? false
      : compared.every((table) => table.ready)
        ? true
        : null,
  };
}
