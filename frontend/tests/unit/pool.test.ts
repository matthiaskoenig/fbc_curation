import { describe, expect, it, vi } from "vitest";

import { planFor } from "../../src/engine/plan";
import {
  CancelledError,
  type PoolEvent,
  createPool,
  effectiveWorkers,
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
