/**
 * One column of a table the page shows.
 *
 * This lives apart from the engine because a report read out of an archive has columns of the
 * same kind, and neither side should have to import the other's module to describe one.
 */
export type Column = {
  /** The key of this column in a row. */
  key: string;
  /**
   * What tells this column apart when two of them read the same key, which happens when a
   * value is shown once as a number and once as a drawing. Defaults to `key`.
   */
  id?: string;
  /**
   * How the cell is drawn. `text` is the value as the module gave it. `fraction` draws it
   * against a reference, `range` draws `key`..`to` on a scale shared by every row, so two
   * reactions can be compared by eye. A drawing shows numbers the table already carries;
   * it never introduces one the module did not return.
   */
  render?: "text" | "fraction" | "range";
  /** For `range`: the key holding the upper end. */
  to?: string;
  /** What the header reads. */
  label: string;
  /** Whether the values sort and align as numbers rather than as text. */
  numeric: boolean;
};
