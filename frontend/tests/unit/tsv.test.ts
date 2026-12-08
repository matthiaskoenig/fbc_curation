import { describe, expect, it } from "vitest";

import type { Row } from "../../src/engine/engine";
import type { Column } from "../../src/types/table";
import { tableFilename, toTsv } from "../../src/model/tsv";

const COLUMNS: Column[] = [
  { key: "reaction", label: "reaction", numeric: false },
  { key: "status", label: "status", numeric: false },
  { key: "value", label: "value", numeric: true },
  { key: "value", id: "relative", label: "relative to optimum", numeric: true, render: "fraction" },
];

describe("toTsv", () => {
  it("names the columns the way the module does, not the way the page labels them", () => {
    expect(toTsv([], COLUMNS).split("\n")[0]).toBe("reaction\tstatus\tvalue");
  });

  it("leaves out a column that is only drawn, since it carries no value of its own", () => {
    expect(toTsv([], COLUMNS).split("\n")[0]).not.toContain("relative");
  });

  it("writes the value exactly as the module gave it, not as the page rounded it", () => {
    const rows: Row[] = [{ reaction: "R1", status: "optimal", value: 0.8739215069684306 }];
    expect(toTsv(rows, COLUMNS)).toContain("0.8739215069684306");
  });

  it("writes a value the solver did not give as an empty field", () => {
    const rows: Row[] = [{ reaction: "R1", status: "infeasible", value: null }];
    expect(toTsv(rows, COLUMNS).split("\n")[1]).toBe("R1\tinfeasible\t");
  });

  it("ends with a newline, so the file is a well formed text file", () => {
    expect(toTsv([{ reaction: "R1", status: "optimal", value: 1 }], COLUMNS)).toMatch(/\n$/u);
  });

  it("refuses a value that would break the format rather than writing a broken file", () => {
    // A tab or a newline inside a field would make the row unreadable, and a FROG
    // identifier never contains one: if the module ever sent one, that is worth stopping on.
    expect(() => toTsv([{ reaction: "a\tb", status: "optimal", value: 1 }], COLUMNS)).toThrow(
      /tab|newline/iu,
    );
  });
});

describe("tableFilename", () => {
  it("names the file after the model and the table", () => {
    expect(tableFilename("e_coli_core.xml", "fva", "float")).toBe("e_coli_core_fva.tsv");
  });

  it("says which arithmetic produced it when it was not the ordinary one", () => {
    expect(tableFilename("e_coli_core.xml", "fva", "exact")).toBe("e_coli_core_fva_exact.tsv");
  });

  it("keeps a name a file system will take", () => {
    expect(tableFilename("a/b c.xml", "objective", "float")).toBe("a_b_c_objective.tsv");
  });
});
