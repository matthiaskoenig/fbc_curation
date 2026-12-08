import { describe, expect, it } from "vitest";

import { planFor } from "../../src/engine/plan";

describe("planFor", () => {
  it("runs the objective first", () => expect(planFor()[0]!.table).toBe("objective"));

  it("covers the four tables once each", () => {
    const plan = planFor();
    expect(plan.map((task) => task.table)).toEqual([
      "objective",
      "fva",
      "reactionDeletion",
      "geneDeletion",
    ]);
    expect(new Set(plan.map((task) => task.id)).size).toBe(plan.length);
  });

  it("names each task after its table", () => {
    for (const task of planFor()) {
      expect(task.id).toBe(task.table);
    }
  });
});
