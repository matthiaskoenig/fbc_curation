import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { planFor } from "../../src/engine/plan";
import {
  CancelledError,
  type PoolEvent,
  createPool,
  effectiveWorkers,
  describeModel,
  readArchive,
} from "../../src/engine/pool";

type Request = { id: string; table: string; modelText: string };

/**
 * A stand-in for a real `Worker`.
 *
 * The pool only ever uses `postMessage`, `onmessage`, `onerror` and `terminate`, so a stub
 * that answers how a worker would is enough to test the pool with no wasm and no DOM. The
 * answer is deliberately asynchronous: a synchronous one would hide a pool that only ever
 * keeps one task in flight.
 */
class StubWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly seen: Request[] = [];
  terminated = 0;
  private dead = false;

  constructor(private readonly answer: (request: Request, worker: StubWorker) => void) {}

  postMessage(request: Request): void {
    this.seen.push(request);
    queueMicrotask(() => {
      if (!this.dead) {
        this.answer(request, this);
      }
    });
  }

  terminate(): void {
    this.terminated += 1;
    this.dead = true;
  }

  reply(data: unknown): void {
    this.onmessage?.({ data });
  }
}

/** Spawns stubs that all answer the same way, and keeps every one for inspection. */
function stubs(answer: (request: Request, worker: StubWorker) => void) {
  const made: StubWorker[] = [];
  const spawn = vi.fn(() => {
    const worker = new StubWorker(answer);
    made.push(worker);
    return worker as unknown as Worker;
  });
  return { made, spawn };
}

const rowsFor = (table: string) => [{ id: `${table}-1` }, { id: `${table}-2` }];

const answersWithRows = (request: Request, worker: StubWorker) =>
  worker.reply({ id: request.id, rows: rowsFor(request.table) });

describe("createPool", () => {
  it("returns one entry per task, keyed by task id", async () => {
    const { spawn } = stubs(answersWithRows);
    const pool = createPool({ workers: 2, spawn });
    const results = await pool.run("<sbml/>", planFor(), () => {});
    expect([...results.keys()].sort()).toEqual(
      ["fva", "geneDeletion", "objective", "reactionDeletion"].sort(),
    );
    expect(results.get("fva")).toEqual(rowsFor("fva"));
  });

  it("keeps every worker busy", async () => {
    let inFlight = 0;
    let highWater = 0;
    const { spawn } = stubs((request, worker) => {
      inFlight -= 1;
      worker.reply({ id: request.id, rows: [] });
    });
    const pool = createPool({ workers: 2, spawn });
    await pool.run("<sbml/>", planFor(), (event: PoolEvent) => {
      if (event.kind === "started") {
        inFlight += 1;
        highWater = Math.max(highWater, inFlight);
      }
    });
    expect(highWater).toBeGreaterThanOrEqual(2);
  });

  it("never starts more workers than it was given", async () => {
    const { spawn } = stubs(answersWithRows);
    const pool = createPool({ workers: 2, spawn });
    await pool.run("<sbml/>", planFor(), () => {});
    expect(spawn).toHaveBeenCalledTimes(2);
  });

  it("emits started then finished for each task", async () => {
    const { spawn } = stubs(answersWithRows);
    const pool = createPool({ workers: 2, spawn });
    const events: PoolEvent[] = [];
    await pool.run("<sbml/>", planFor(), (event) => events.push(event));

    expect(events).toHaveLength(8);
    for (const task of planFor()) {
      const mine = events.filter((event) => event.task === task.id);
      expect(
        mine.map((event) => event.kind),
        task.id,
      ).toEqual(["started", "finished"]);
    }
  });

  it("reports each task's row count and duration", async () => {
    const { spawn } = stubs(answersWithRows);
    const pool = createPool({ workers: 2, spawn });
    const finished: PoolEvent[] = [];
    await pool.run("<sbml/>", planFor(), (event) => {
      if (event.kind === "finished") {
        finished.push(event);
      }
    });
    expect(finished).toHaveLength(4);
    for (const event of finished) {
      expect(event.kind === "finished" && event.rows).toBe(2);
      expect(event.kind === "finished" && event.seconds).toBeGreaterThanOrEqual(0);
    }
  });

  it("fails the run with the worker's reason", async () => {
    const { spawn } = stubs((request, worker) => {
      if (request.table === "objective") {
        worker.reply({ id: request.id, error: "no fbc package" });
      } else {
        answersWithRows(request, worker);
      }
    });
    // One worker, so the objective's failure lands before anything after it is started.
    const pool = createPool({ workers: 1, spawn });
    await expect(pool.run("<sbml/>", planFor(), () => {})).rejects.toThrow("no fbc package");
  });

  it("does not start the remaining tasks after a failure", async () => {
    const { made, spawn } = stubs((request, worker) =>
      worker.reply({ id: request.id, error: "no fbc package" }),
    );
    const pool = createPool({ workers: 1, spawn });
    await expect(pool.run("<sbml/>", planFor(), () => {})).rejects.toThrow();
    expect(made[0]!.seen).toHaveLength(1);
  });

  it("does not retry a failed task", async () => {
    const { made, spawn } = stubs((request, worker) =>
      worker.reply({ id: request.id, error: "no fbc package" }),
    );
    const pool = createPool({ workers: 1, spawn });
    await expect(pool.run("<sbml/>", planFor(), () => {})).rejects.toThrow();
    expect(made[0]!.seen.filter((seen) => seen.id === "objective")).toHaveLength(1);
  });

  it("fails the run when a worker dies", async () => {
    const { spawn } = stubs((_request, worker) => worker.onerror?.({ message: "out of memory" }));
    const pool = createPool({ workers: 1, spawn });
    const error = await pool.run("<sbml/>", planFor(), () => {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/worker/i);
  });

  it("terminates the workers it made when a later spawn fails", async () => {
    const made: StubWorker[] = [];
    const spawn = vi.fn(() => {
      if (made.length === 2) {
        throw new Error("the browser refused another worker");
      }
      const worker = new StubWorker(() => {});
      made.push(worker);
      return worker as unknown as Worker;
    });
    const pool = createPool({ workers: 4, spawn });
    await expect(pool.run("<sbml/>", planFor(), () => {})).rejects.toThrow(/worker/i);
    expect(made).toHaveLength(2);
    for (const worker of made) {
      expect(worker.terminated).toBe(1);
    }
  });

  it("says how many workers a run will use", () => {
    expect(effectiveWorkers(8, 4)).toBe(4);
    expect(effectiveWorkers(2, 4)).toBe(2);
    expect(effectiveWorkers(0, 4)).toBe(1);
  });

  it("terminates every worker on cancel", async () => {
    const { made, spawn } = stubs(() => {});
    const pool = createPool({ workers: 2, spawn });
    const running = pool.run("<sbml/>", planFor(), () => {});
    await Promise.resolve();
    pool.cancel();
    await expect(running).rejects.toThrow(CancelledError);
    expect(made).toHaveLength(2);
    for (const worker of made) {
      expect(worker.terminated).toBe(1);
    }
  });

  it("rejects with CancelledError on cancel", async () => {
    const { spawn } = stubs(() => {});
    const pool = createPool({ workers: 2, spawn });
    const running = pool.run("<sbml/>", planFor(), () => {});
    await Promise.resolve();
    pool.cancel();
    await expect(running).rejects.toBeInstanceOf(CancelledError);
  });

  it("exposes no partial result after a cancel", async () => {
    // The first task answers, the rest never do, so there is a finished task to leak.
    const { spawn } = stubs((request, worker) => {
      if (request.table === "objective") {
        answersWithRows(request, worker);
      }
    });
    const pool = createPool({ workers: 1, spawn });
    const running = pool.run("<sbml/>", planFor(), () => {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    pool.cancel();
    const error = await running.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CancelledError);
    expect(error).not.toHaveProperty("rows");
    expect(error).not.toHaveProperty("results");
  });

  it("refuses a second run after a cancel", async () => {
    const { spawn } = stubs(() => {});
    const pool = createPool({ workers: 1, spawn });
    const running = pool.run("<sbml/>", planFor(), () => {});
    await Promise.resolve();
    pool.cancel();
    await expect(running).rejects.toThrow(CancelledError);
    await expect(pool.run("<sbml/>", planFor(), () => {})).rejects.toThrow(CancelledError);
  });
});

describe("a table split across workers", () => {
  /** A model of four reactions and two genes, described as the engine would describe it. */
  const SHAPE = {
    reactions: ["R0", "R1", "R2", "R3"],
    genes: ["G0", "G1"],
    objectives: ["obj"],
    activeObjective: "obj",
    species: 3,
  };

  /** A worker that answers a row per name it was asked for, named after that row. */
  const answersItsSubset = (request: Request, worker: StubWorker): void => {
    const subset = (request as Request & { subset?: string[] }).subset;
    const rows = (subset ?? ["whole"]).map((name) => ({ id: name }));
    worker.onmessage?.({ data: { id: request.id, rows } });
  };

  it("hands each worker the rows its piece covers", async () => {
    const { spawn, made } = stubs(answersItsSubset);
    const plan = [
      {
        id: "fva#0",
        resultId: "fva",
        table: "fva" as const,
        mode: "float" as const,
        shard: 0,
        rows: 2,
        subset: ["R0", "R1"],
      },
      {
        id: "fva#1",
        resultId: "fva",
        table: "fva" as const,
        mode: "float" as const,
        shard: 1,
        rows: 2,
        subset: ["R2", "R3"],
      },
    ];
    await createPool({ workers: 2, spawn }).run("<sbml/>", plan, () => {});

    const asked = made.flatMap((worker) =>
      worker.seen.map((request) => (request as Request & { subset?: string[] }).subset),
    );
    expect(asked).toEqual(
      expect.arrayContaining([
        ["R0", "R1"],
        ["R2", "R3"],
      ]),
    );
  });

  it("rejoins the pieces of a table in document order, not in the order they finish", async () => {
    // The point of the shard number. Two workers answering out of order would otherwise give
    // a table whose rows are shuffled, which a reader cannot see is wrong.
    const slowFirstPiece = (request: Request, worker: StubWorker): void => {
      const subset = (request as Request & { subset?: string[] }).subset ?? [];
      const rows = subset.map((name) => ({ id: name }));
      const delay = request.id.endsWith("#0") ? 20 : 0;
      setTimeout(() => worker.onmessage?.({ data: { id: request.id, rows } }), delay);
    };
    const { spawn } = stubs(slowFirstPiece);
    const plan = planFor("float", SHAPE, 1).filter((task) => task.table === "fva");
    // One piece per worker, two pieces, so the later one really does come back first.
    const split = [
      { ...plan[0]!, id: "fva#0", shard: 0, rows: 2, subset: ["R0", "R1"] },
      { ...plan[0]!, id: "fva#1", shard: 1, rows: 2, subset: ["R2", "R3"] },
    ];

    const results = await createPool({ workers: 2, spawn }).run("<sbml/>", split, () => {});
    expect(results.get("fva")).toEqual([{ id: "R0" }, { id: "R1" }, { id: "R2" }, { id: "R3" }]);
  });

  it("reports every piece as it lands, so progress can be counted in rows", async () => {
    const { spawn } = stubs(answersItsSubset);
    const plan = planFor("float", SHAPE, 1);
    const finished: { task: string; rows: number }[] = [];
    await createPool({ workers: 2, spawn }).run("<sbml/>", plan, (event: PoolEvent) => {
      if (event.kind === "finished") {
        finished.push({ task: event.task, rows: event.rows });
      }
    });
    expect(finished).toHaveLength(plan.length);
    expect(finished.reduce((sum, one) => sum + one.rows, 0)).toBe(
      // Every row of every table: the objective answers whole, the rest by subset.
      1 + SHAPE.reactions.length * 2 + SHAPE.genes.length,
    );
  });
});

describe("one-shot workers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("cleans up after a successful reply", async () => {
    const shape = { reactions: ["R1"], genes: [] };
    const { made, spawn } = stubs((_, worker) => worker.reply({ shape }));
    await expect(describeModel("model", spawn)).resolves.toEqual(shape);
    expect(made[0]?.terminated).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cleans up after a worker error", async () => {
    const { made, spawn } = stubs((_, worker) => worker.onerror?.({ message: "failed" }));
    await expect(describeModel("model", spawn)).rejects.toThrow("failed");
    expect(made[0]?.terminated).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("terminates an unresponsive archive reader", async () => {
    const { made, spawn } = stubs(() => {});
    const rejected = expect(readArchive(new Uint8Array(), spawn)).rejects.toThrow(/timed out/i);
    await vi.advanceTimersByTimeAsync(60_000);
    await rejected;
    expect(made[0]?.terminated).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cleans up when posting a model throws", async () => {
    const worker = new StubWorker(() => {});
    worker.postMessage = () => {
      throw new Error("clone failed");
    };
    await expect(describeModel("model", () => worker as unknown as Worker)).rejects.toThrow(
      "clone failed",
    );
    expect(worker.terminated).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
