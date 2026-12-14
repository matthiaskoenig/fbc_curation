import { describe, expect, it } from "vitest";

import type { ModelShape } from "../../src/engine/engine";
import { chunkSize, planFor, rowsPlanned } from "../../src/engine/plan";

/** A model of the given size, with names the engine would have given. */
function shape(reactions: number, genes: number): ModelShape {
  return {
    reactions: Array.from({ length: reactions }, (_, at) => `R${at}`),
    genes: Array.from({ length: genes }, (_, at) => `G${at}`),
    objectives: ["obj"],
    activeObjective: "obj",
    species: Math.round(reactions * 0.7),
  };
}

/** e_coli_core, as the engine describes it. */
const SMALL = shape(95, 137);
/** iCGB21FR, the largest model the project ships an example of. */
const LARGE = shape(1539, 805);

describe("planFor", () => {
  it("runs the objective first", () => expect(planFor()[0]!.table).toBe("objective"));

  it("covers the four tables once each when the model is not described", () => {
    const plan = planFor();
    expect(plan.map((task) => task.table)).toEqual([
      "objective",
      "fva",
      "reactionDeletion",
      "geneDeletion",
    ]);
    expect(new Set(plan.map((task) => task.id)).size).toBe(plan.length);
  });

  it("asks for every row of every table exactly once", () => {
    // The property that matters: a row asked for twice is a duplicate in the report, and a
    // row never asked for is a row missing from it. Either makes the report wrong.
    const plan = planFor("float", LARGE, 8);
    const asked = (table: string): string[] =>
      plan.filter((task) => task.table === table).flatMap((task) => task.subset ?? []);

    expect(asked("fva")).toEqual(LARGE.reactions);
    expect(asked("reactionDeletion")).toEqual(LARGE.reactions);
    expect(asked("geneDeletion")).toEqual(LARGE.genes);
  });

  it("keeps the pieces of a table in document order", () => {
    // The pieces come back in whatever order the workers finish and are rejoined by this
    // position, so the order the rows were handed out in is the order of the finished table.
    const plan = planFor("float", LARGE, 8);
    const fva = plan.filter((task) => task.table === "fva");
    expect(fva.map((task) => task.shard)).toEqual(fva.map((_, at) => at));
  });

  it("says how many rows each table will have, before any of them exist", () => {
    // This is the denominator of the progress bar and of the estimate.
    expect(rowsPlanned(planFor("float", SMALL, 4))).toEqual({
      objective: 1,
      fva: 95,
      reactionDeletion: 95,
      geneDeletion: 137,
    });
  });

  it("gives every table a piece in the first round of work", () => {
    // Each table's estimate is its own measured rate, so each needs a finished piece early.
    // Interleaved, the first few pieces cover all three large tables; table by table they
    // would not, and the deletion tables would have no estimate until the variability table
    // was nearly done.
    const plan = planFor("float", LARGE, 8);
    const firstRound = plan.slice(0, 4).map((task) => task.table);
    expect(new Set(firstRound)).toEqual(
      new Set(["objective", "fva", "reactionDeletion", "geneDeletion"]),
    );
  });

  it("keys the pieces of one table to one result, and tells them apart", () => {
    const plan = planFor("float", LARGE, 8);
    const fva = plan.filter((task) => task.table === "fva");
    expect(new Set(fva.map((task) => task.resultId))).toEqual(new Set(["fva"]));
    expect(new Set(fva.map((task) => task.id)).size).toBe(fva.length);
  });

  it("keeps the two arithmetics apart", () => {
    const plan = planFor("both", SMALL, 4);
    const float = plan.filter((task) => task.mode === "float");
    const exact = plan.filter((task) => task.mode === "exact");
    expect(float.length).toBe(exact.length);
    expect(new Set(exact.map((task) => task.resultId))).toEqual(
      new Set(["objective:exact", "fva:exact", "reactionDeletion:exact", "geneDeletion:exact"]),
    );
  });

  it("never splits the objective table", () => {
    const plan = planFor("float", LARGE, 8);
    const objective = plan.filter((task) => task.table === "objective");
    expect(objective).toHaveLength(1);
    expect(objective[0]!.subset).toBeUndefined();
  });

  it("asks once for a table with no rows at all", () => {
    // A model with no gene products has an empty gene deletion table, and that is part of
    // the report rather than a gap in it.
    const plan = planFor("float", shape(10, 0), 4);
    const genes = plan.filter((task) => task.table === "geneDeletion");
    expect(genes).toHaveLength(1);
    expect(genes[0]!.subset).toEqual([]);
    expect(genes[0]!.rows).toBe(0);
  });

  it("gives more workers more pieces to draw from", () => {
    const few = planFor("float", LARGE, 2).filter((task) => task.table === "fva").length;
    const many = planFor("float", LARGE, 16).filter((task) => task.table === "fva").length;
    expect(many).toBeGreaterThan(few);
  });
});

describe("chunkSize", () => {
  it("keeps a piece big enough to be worth a call", () => {
    // Every call re-reads the document, which on a genome scale model costs about what one
    // row of the variability table costs. A piece of one row would spend half its time
    // reading; the floor is what stops that.
    expect(chunkSize(4, 16)).toBe(16);
    expect(chunkSize(95, 64)).toBe(16);
  });

  it("splits a large table evenly across the workers, several pieces each", () => {
    // 1539 rows over 8 workers: a piece is about a thirty-second of the table, so a worker
    // that draws easy rows comes back for more rather than idling to the end.
    expect(chunkSize(1539, 8)).toBe(49);
    expect(Math.ceil(1539 / 49)).toBe(32);
  });

  it("treats no workers as one, rather than dividing by zero", () => {
    expect(chunkSize(95, 0)).toBeGreaterThan(0);
    expect(Number.isFinite(chunkSize(95, 0))).toBe(true);
  });
});
