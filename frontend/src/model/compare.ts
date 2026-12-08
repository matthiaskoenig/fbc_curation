import type { Cell, Row } from "../engine/engine";
import type { Column } from "../types/table";

/**
 * The tolerances the FROG specification compares two reports at, under "Treating numeric
 * values": two values are the same answer when `|a-b| < atol + rtol * max(|a|,|b|)`.
 *
 * These are the specification's numbers, the same pair `fbc_curation.compare` applies, and
 * they are constants of the format rather than of an implementation. The verdict over a
 * whole report - which tables, which severities, what the outcome is called - belongs to
 * the engine, and moves there with fbc-core issue 6. What this file does is narrower: two
 * tables the page itself just computed from one model, told apart row by row.
 */
export const ABSOLUTE_TOLERANCE = 1e-6;
export const RELATIVE_TOLERANCE = 1e-4;

/** Whether two numbers are the same answer, by the specification's rule. */
export function isClose(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    // An infinite bound is a bound, not a magnitude: it matches only itself.
    return a === b;
  }
  return (
    Math.abs(a - b) < ABSOLUTE_TOLERANCE + RELATIVE_TOLERANCE * Math.max(Math.abs(a), Math.abs(b))
  );
}

/** One place two tables disagree. */
export type Difference = {
  /** The row, by the identifier its table is keyed on. */
  key: string;
  /** The column that differs, or "" when the row is missing from one side. */
  column: string;
  left: Cell;
  right: Cell;
  /** How far apart, for a numeric column. Undefined where the difference is not numeric. */
  absolute?: number;
  relative?: number;
};

/** What comparing two tables found. */
export type Comparison = {
  /** Rows both tables hold, which are the rows a difference could be found in. */
  compared: number;
  differences: Difference[];
  /** True when nothing was found: the two tables are the same answer. */
  agree: boolean;
};

/** A key a row does not carry reads as nothing, the same as a value the solver did not give. */
const cell = (value: Cell | undefined): Cell => value ?? null;

/** A finite number, or nothing. */
function numberOf(value: Cell | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * The column a table is keyed on.
 *
 * The first column of every table the engine returns is its identifier - the objective,
 * the reaction, the gene - which is what the FROG specification keys these tables on too.
 */
function keyColumn(columns: Column[]): string {
  return columns[0]?.key ?? "";
}

/**
 * The columns a difference can be found in.
 *
 * A drawn column reads a key a text column already carries, so comparing it as well would
 * report the same difference twice.
 */
function comparable(columns: Column[]): Column[] {
  const key = keyColumn(columns);
  return columns.filter((column) => (column.render ?? "text") === "text" && column.key !== key);
}

/** Rows by their identifier. */
function byKey(rows: Row[], key: string): Map<string, Row> {
  return new Map(rows.map((row) => [String(row[key] ?? ""), row]));
}

/**
 * Two tables of the same kind, told apart row by row.
 *
 * Numbers are compared at the specification's tolerances; a status is compared exactly,
 * because no tolerance forgives an answer that changed from optimal to infeasible. A value
 * one side has and the other does not is a difference: the solvers disagreed about whether
 * there is an answer at all.
 */
export function compareTables(left: Row[], right: Row[], columns: Column[]): Comparison {
  const key = keyColumn(columns);
  const leftRows = byKey(left, key);
  const rightRows = byKey(right, key);
  const differences: Difference[] = [];
  let compared = 0;

  for (const id of leftRows.keys()) {
    if (!rightRows.has(id)) {
      differences.push({ key: id, column: "", left: "present", right: "missing" });
    }
  }
  for (const id of rightRows.keys()) {
    if (!leftRows.has(id)) {
      differences.push({ key: id, column: "", left: "missing", right: "present" });
    }
  }

  for (const [id, a] of leftRows) {
    const b = rightRows.get(id);
    if (b === undefined) {
      continue;
    }
    compared += 1;
    for (const column of comparable(columns)) {
      const difference = differenceIn(id, column, a[column.key], b[column.key]);
      if (difference !== null) {
        differences.push(difference);
      }
    }
  }

  return { compared, differences, agree: differences.length === 0 };
}

/** One column of one row, or null when the two sides are the same answer. */
function differenceIn(
  id: string,
  column: Column,
  left: Cell | undefined,
  right: Cell | undefined,
): Difference | null {
  if (!column.numeric) {
    return left === right
      ? null
      : { key: id, column: column.key, left: cell(left), right: cell(right) };
  }
  const a = numberOf(left);
  const b = numberOf(right);
  if (a === null && b === null) {
    return null;
  }
  if (a === null || b === null) {
    return { key: id, column: column.key, left: cell(left), right: cell(right) };
  }
  if (isClose(a, b)) {
    return null;
  }
  const absolute = Math.abs(a - b);
  const scale = Math.max(Math.abs(a), Math.abs(b));
  return {
    key: id,
    column: column.key,
    left: cell(left),
    right: cell(right),
    absolute,
    relative: scale === 0 ? 0 : absolute / scale,
  };
}
