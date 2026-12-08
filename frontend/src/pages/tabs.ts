import type { Tab } from "../components/TableTabs.vue";
import { COLUMNS, type Row, type TableName } from "../engine/engine";
import { tableFilename } from "../model/tsv";
import type { TableProgress } from "../stores/run";

/** What each table is called on the page. The keys are the module's, these are the reader's. */
const LABELS: Record<TableName, string> = {
  objective: "Objective",
  fva: "Flux variability",
  reactionDeletion: "Reaction deletion",
  geneDeletion: "Gene deletion",
};

/** The tables whose values are drawn against the objective's optimum. */
const AGAINST_OPTIMUM: TableName[] = ["reactionDeletion", "geneDeletion"];

/**
 * One tab per task of the run.
 *
 * A run in both arithmetics produces two of each table, so the tabs come from the tasks
 * rather than from the four table names, and the exact ones say so in their label. The
 * floating point ones do not: that is the ordinary case, and labelling it would suggest a
 * choice was made where none was.
 */
export function tabsFor(
  tables: Record<string, TableProgress>,
  results: Map<string, Row[]>,
  optimum: number | undefined,
  model = "model.xml",
): Tab[] {
  return Object.entries(tables).map(([id, progress]) => ({
    key: id,
    label: progress.mode === "exact" ? `${LABELS[progress.table]} (exact)` : LABELS[progress.table],
    rows: results.get(id) ?? null,
    columns: COLUMNS[progress.table],
    reference: AGAINST_OPTIMUM.includes(progress.table) ? optimum : undefined,
    filename: tableFilename(model, progress.table, progress.mode),
    pending:
      progress.state === "running" ? "Computing this table." : "Waiting for the tables before it.",
  }));
}
