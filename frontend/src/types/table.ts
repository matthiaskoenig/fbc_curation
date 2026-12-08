/**
 * One column of a table the page shows.
 *
 * This lives apart from the engine because a report read out of an archive has columns of the
 * same kind, and neither side should have to import the other's module to describe one.
 */
export type Column = {
  /** The key of this column in a row. */
  key: string;
  /** What the header reads. */
  label: string;
  /** Whether the values sort and align as numbers rather than as text. */
  numeric: boolean;
};
