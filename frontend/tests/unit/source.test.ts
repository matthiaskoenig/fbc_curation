import { describe, expect, it } from "vitest";

import { entryFromQuery } from "../../src/model/source";

describe("entryFromQuery", () => {
  it("reads a url parameter", () =>
    expect(entryFromQuery("?url=https%3A%2F%2Fh%2Fm.xml")).toEqual({
      kind: "url",
      url: "https://h/m.xml",
    }));

  it("reads an example parameter", () =>
    expect(entryFromQuery("?example=e_coli_core")).toEqual({
      kind: "example",
      id: "e_coli_core",
    }));

  it("ignores an empty query", () => expect(entryFromQuery("")).toBeNull());

  it("ignores a query with neither parameter", () =>
    expect(entryFromQuery("?theme=dark")).toBeNull());

  it("prefers url when both are given", () =>
    expect(entryFromQuery("?example=e_coli_core&url=https%3A%2F%2Fh%2Fm.xml")).toEqual({
      kind: "url",
      url: "https://h/m.xml",
    }));
});
