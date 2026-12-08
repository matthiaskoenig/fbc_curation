import type { FoundReport } from "./archive";

/** Where a model came from, which the page shows so a visitor can tell one run from another. */
export type Origin = "upload" | "url" | "example";

/** An SBML document the page has in hand, with the filename a report will be named after. */
export type ModelSource = {
  text: string;
  filename: string;
  origin: Origin;
  /**
   * FROG reports the archive this came from already carried.
   *
   * A visitor who opens an archive with a report in it is usually asking whether this
   * engine gets the same answers, so the reports travel with the model and a run is
   * compared against them. Empty for a plain model, and for an archive with none.
   */
  reports?: FoundReport[];
};

/** What a link carried, when it carried anything. */
export type QueryEntry = { kind: "url"; url: string } | { kind: "example"; id: string } | null;

/** Anything that stopped a model from being opened, in words a visitor can act on. */
export class SourceError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SourceError";
  }
}

/**
 * Reads what a link asked for.
 *
 * The parameters sit before the hash, so they survive hash routing and a shared link to a
 * model keeps working. `url` wins over `example`, because a link that carries both was
 * almost certainly built by hand to point at a specific model.
 *
 * @param search the query string, with or without its leading `?`
 */
export function entryFromQuery(search: string): QueryEntry {
  const parameters = new URLSearchParams(search);

  const url = parameters.get("url");
  if (url !== null && url !== "") {
    return { kind: "url", url };
  }

  const id = parameters.get("example");
  if (id !== null && id !== "") {
    return { kind: "example", id };
  }

  return null;
}
