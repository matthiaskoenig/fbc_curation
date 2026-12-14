import { describe, expect, it, vi } from "vitest";

import { COLUMNS, type Row } from "../../src/engine/engine";
import { compareTables, isClose } from "../../src/model/compare";

describe("isClose", () => {
  // The FROG specification, "Treating numeric values": |a-b| < atol + rtol * max(|a|,|b|),
  // with atol 1e-6 and rtol 1e-4. The same rule the Python comparison applies.
  it("accepts a relative difference under the bar", () =>
    expect(isClose(1, 1 + 0.9e-4)).toBe(true));
  it("rejects one over it", () => expect(isClose(1, 1 + 1.1e-4)).toBe(false));
  it("accepts an absolute difference under the bar near zero", () =>
    expect(isClose(0, 0.9e-6)).toBe(true));
  it("rejects one over it", () => expect(isClose(0, 1.1e-6)).toBe(false));
  it("calls two infinities of the same sign equal", () =>
    expect(isClose(Infinity, Infinity)).toBe(true));
  it("calls an infinity and a number different", () => expect(isClose(Infinity, 1e30)).toBe(false));
});

const FVA = COLUMNS.fva;
const row = (reaction: string, minimum: number, maximum: number, status = "optimal"): Row => ({
  reaction,
  status,
  flux: minimum,
  minimum,
  maximum,
});

describe("compareTables", () => {
  it("selects comparable columns once for a large table", () => {
    const columns = [...FVA];
    const filter = vi.spyOn(columns, "filter");
    const rows = Array.from({ length: 1_000 }, (_, i) => row(`R${i}`, 0, 1));

    expect(compareTables(rows, rows, columns).compared).toBe(1_000);
    expect(filter.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it("counts missing rows and cell differences beyond the retained sample", () => {
    const left = [row("shared", 0, 1), row("left-only", 0, 1)];
    const right = [row("shared", 0, 2, "infeasible"), row("right-only", 0, 1)];
    const full = compareTables(left, right, FVA);

    expect(full.differences).toHaveLength(4);
    expect(full.differenceCount).toBe(4);
    expect(compareTables(left, right, FVA, 3)).toEqual({
      compared: 1,
      differenceCount: 4,
      differences: full.differences.slice(0, 3),
      agree: false,
    });
    expect(compareTables(left, right, FVA, 0)).toEqual({
      compared: 1,
      differenceCount: 4,
      differences: [],
      agree: false,
    });
  });

  it("finds nothing between a table and itself", () => {
    const rows = [row("R1", 0, 1), row("R2", -5, 5)];
    const result = compareTables(rows, rows, FVA);
    expect(result.differences).toEqual([]);
    expect(result.differenceCount).toBe(0);
    expect(result.compared).toBe(2);
    expect(result.agree).toBe(true);
  });

  it("ignores a difference the specification calls the same answer", () => {
    const result = compareTables([row("R1", 0, 1)], [row("R1", 0, 1 + 0.9e-4)], FVA);
    expect(result.agree).toBe(true);
  });

  it("reports a difference over the bar, with both values and how far apart they are", () => {
    const result = compareTables([row("R1", 0, 1)], [row("R1", 0, 1.5)], FVA);
    expect(result.differences).toHaveLength(1);
    expect(result.differences[0]).toMatchObject({
      key: "R1",
      column: "maximum",
      left: 1,
      right: 1.5,
    });
    expect(result.differences[0]!.absolute).toBeCloseTo(0.5, 10);
    expect(result.differences[0]!.relative).toBeCloseTo(0.5 / 1.5, 10);
  });

  it("reports a status that changed, which no tolerance forgives", () => {
    const result = compareTables([row("R1", 0, 1)], [row("R1", 0, 1, "infeasible")], FVA);
    expect(result.differences.some((d) => d.column === "status")).toBe(true);
  });

  it("reports a row only one side has", () => {
    const result = compareTables([row("R1", 0, 1), row("R2", 0, 1)], [row("R1", 0, 1)], FVA);
    expect(result.differences).toHaveLength(1);
    expect(result.differences[0]).toMatchObject({ key: "R2", column: "", left: "present" });
    expect(result.differences[0]!.right).toBe("missing");
  });

  it("counts only the rows both sides have as compared", () => {
    const result = compareTables([row("R1", 0, 1), row("R2", 0, 1)], [row("R1", 0, 1)], FVA);
    expect(result.compared).toBe(1);
  });

  it("treats a value missing on one side as a difference rather than as agreement", () => {
    const left = [row("R1", 0, 1)];
    const right: Row[] = [
      { reaction: "R1", status: "optimal", flux: 0, minimum: 0, maximum: null },
    ];
    expect(compareTables(left, right, FVA).agree).toBe(false);
  });

  it("says nothing about a value neither side has", () => {
    const rows: Row[] = [
      { reaction: "R1", status: "infeasible", flux: null, minimum: null, maximum: null },
    ];
    expect(compareTables(rows, rows, FVA).agree).toBe(true);
  });

  it("compares a drawn column once, through the value it reads", () => {
    // The fraction and range columns read keys the text columns already carry: comparing
    // them again would report the same difference twice.
    const result = compareTables([row("R1", 0, 1)], [row("R1", 0, 1.5)], FVA);
    expect(result.differences.map((d) => d.column)).toEqual(["maximum"]);
  });

  it("keys the deletion tables by their own identifier", () => {
    const left: Row[] = [{ id: "R1", status: "optimal", value: 1 }];
    const right: Row[] = [{ id: "R1", status: "optimal", value: 2 }];
    const result = compareTables(left, right, COLUMNS.reactionDeletion);
    expect(result.differences[0]).toMatchObject({ key: "R1", column: "value" });
  });
});
