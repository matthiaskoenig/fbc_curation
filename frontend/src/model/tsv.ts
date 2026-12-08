import type { Arithmetic, Cell, Row, TableName } from "../engine/engine";
import type { Column } from "../types/table";

/**
 * One table as tab separated text.
 *
 * This is the table the page is showing, written out as the module returned it: the
 * module's own column names, and values at full precision rather than at the six digits a
 * cell shows. It is deliberately not a FROG file. A FROG report has its own column names,
 * its own metadata, and an archive around it, and assembling one belongs in the engine
 * that produced the numbers - see fbc-core issues 5 and 9 - not in a second, divergent
 * writer in a page.
 */
export function toTsv(rows: Row[], columns: Column[]): string {
  // A drawn column reads a key another column already writes, so it would be a duplicate.
  const written = columns.filter((column) => (column.render ?? "text") === "text");
  const lines = [written.map((column) => column.key).join("\t")];
  for (const row of rows) {
    lines.push(written.map((column) => field(row[column.key])).join("\t"));
  }
  return `${lines.join("\n")}\n`;
}

/** One field. A value the solver did not give is an empty field, as in a FROG TSV. */
function field(value: Cell | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  const text = String(value);
  if (text.includes("\t") || text.includes("\n")) {
    // No identifier or number holds one, so this is the module sending something the page
    // does not understand, and a file written anyway would be silently unreadable.
    throw new Error(`a value holds a tab or a newline and cannot be written: ${text}`);
  }
  return text;
}

/** A model filename with its extension off, and anything a file system dislikes replaced. */
const stem = (model: string): string =>
  model.replace(/\.[^.]*$/u, "").replace(/[^A-Za-z0-9_-]+/gu, "_");

/** What the downloaded file is called: the model, the table, and the arithmetic if exact. */
export function tableFilename(model: string, table: TableName, mode: Arithmetic): string {
  return `${stem(model)}_${table}${mode === "exact" ? "_exact" : ""}.tsv`;
}

/** What the whole report is called when it is saved as an archive. */
export function archiveFilename(model: string): string {
  return `${stem(model)}_FROG.omex`;
}

/**
 * Hands text to the browser as a file to save.
 *
 * The object URL is made when the person asks for the file and released straight after,
 * rather than held for every table of every run whether anyone saves it or not.
 */
export function save(filename: string, text: string): void {
  saveBlob(filename, new Blob([text], { type: "text/tab-separated-values" }));
}

/** Hands a file of bytes to the browser to save, by the same route as text. */
export function saveBytes(filename: string, bytes: Uint8Array, type: string): void {
  // A fresh buffer, so the blob is built from a plain ArrayBuffer whatever the caller's
  // view was backed by.
  saveBlob(filename, new Blob([new Uint8Array(bytes).buffer], { type }));
}

function saveBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  // A detached anchor is not acted on: the element has to be in the document for the
  // browser to treat the click as a navigation it should save.
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}
