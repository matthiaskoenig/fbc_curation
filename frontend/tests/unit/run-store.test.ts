// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CancelledError, type Pool, type PoolEvent } from "../../src/engine/pool";
import type { Row } from "../../src/engine/engine";
import type { RunTask } from "../../src/engine/plan";
import type { ModelSource } from "../../src/model/source";
import { useRunStore } from "../../src/stores/run";
import { useSettingsStore } from "../../src/stores/settings";

const SOURCE: ModelSource = { text: "<sbml/>", filename: "m.xml", origin: "upload" };

const rows = (count: number): Row[] => Array.from({ length: count }, (_, at) => ({ id: `r${at}` }));

/**
 * A pool the test drives by hand.
 *
 * `step` plays one task's worth of events and resolves nothing; `settle` ends the run. This
 * is how the store's intermediate states are observed, which a pool that ran to completion
 * in one microtask would hide.
 */
function stubPool() {
  let emit: ((event: PoolEvent) => void) | undefined;
  let finish: ((results: Map<string, Row[]>) => void) | undefined;
  let fail: ((reason: unknown) => void) | undefined;
  const cancel = vi.fn(() => fail?.(new CancelledError()));

  const pool: Pool = {
    cancel,
    run(_modelText: string, _tasks: RunTask[], onEvent) {
      emit = onEvent;
      return new Promise((resolve, reject) => {
        finish = resolve;
        fail = reject;
      });
    },
  };

  return {
    cancel,
    createPool: () => pool,
    started: (task: string) => emit?.({ kind: "started", task }),
    finished: (task: string, count: number, seconds = 1.5) =>
      emit?.({ kind: "finished", task, rows: count, seconds }),
    failedEvent: (task: string, reason: string) => emit?.({ kind: "failed", task, reason }),
    resolve: (results: Map<string, Row[]>) => finish?.(results),
    reject: (reason: unknown) => fail?.(reason),
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("the run", () => {
  it("starts idle with every table waiting", () => {
    const store = useRunStore();
    expect(store.state).toBe("idle");
    expect(Object.values(store.tables).map((table) => table.state)).toEqual([
      "waiting",
      "waiting",
      "waiting",
      "waiting",
    ]);
    expect(Object.keys(store.tables)).toHaveLength(4);
  });

  it("is running once start is called", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    void store.start(SOURCE);
    await tick();
    expect(store.state).toBe("running");
    expect(store.source).toEqual(SOURCE);
  });

  it("marks a table done when its task finishes", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    void store.start(SOURCE);
    await tick();
    pool.started("fva");
    expect(store.tables["fva"]!.state).toBe("running");
    pool.finished("fva", 95, 2.5);
    expect(store.tables["fva"]).toMatchObject({ state: "done", rows: 95, seconds: 2.5 });
  });

  it("is done when all four tables are done", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    const running = store.start(SOURCE);
    await tick();
    const results = new Map<string, Row[]>([["objective", rows(1)]]);
    pool.resolve(results);
    await running;
    expect(store.state).toBe("done");
    expect(store.results.get("objective")).toHaveLength(1);
  });

  it("is failed with the reason when a task fails", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    const running = store.start(SOURCE);
    await tick();
    pool.started("objective");
    pool.finished("objective", 1, 0.2);
    pool.failedEvent("fva", "the model carries no fbc package");
    pool.reject(new Error("the model carries no fbc package"));
    await running;
    expect(store.state).toBe("failed");
    expect(store.reason).toBe("the model carries no fbc package");
    expect(store.tables["objective"]).toMatchObject({ state: "done", rows: 1, seconds: 0.2 });
  });

  it("is cancelled after cancel, and holds no results", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    const running = store.start(SOURCE);
    await tick();
    pool.started("objective");
    pool.finished("objective", 1, 0.2);
    store.cancel();
    await running;
    expect(store.state).toBe("cancelled");
    expect(store.results.size).toBe(0);
    expect(store.reason).toBeNull();
  });

  it("stops every table on cancel, because a cancelled run keeps nothing", async () => {
    // A table left saying "running" after cancel says the analysis is still going, and a
    // table left saying "done" offers rows the store has just thrown away.
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    const running = store.start(SOURCE);
    await tick();
    pool.started("objective");
    pool.finished("objective", 1, 0.2);
    pool.started("fva");
    store.cancel();
    await running;
    expect(Object.values(store.tables).map((table) => table.state)).toEqual([
      "stopped",
      "stopped",
      "stopped",
      "stopped",
    ]);
  });

  it("stops the tables that were still running when the run failed", async () => {
    // The ones that finished keep their check: next to the error, which table got through
    // is what tells a reader where it broke.
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    const running = store.start(SOURCE);
    await tick();
    pool.started("objective");
    pool.finished("objective", 1, 0.2);
    pool.started("fva");
    pool.reject(new Error("the model carries no fbc package"));
    await running;
    expect(store.tables["objective"]).toMatchObject({ state: "done", rows: 1 });
    expect(store.tables["fva"]?.state).toBe("stopped");
    expect(store.tables["geneDeletion"]?.state).toBe("stopped");
  });

  it("counts elapsed seconds while running and stops when done", async () => {
    vi.useFakeTimers();
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    const running = store.start(SOURCE);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(store.elapsedSeconds).toBeGreaterThanOrEqual(3);

    pool.resolve(new Map());
    await running;
    const stopped = store.elapsedSeconds;
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.elapsedSeconds).toBe(stopped);
    vi.useRealTimers();
  });

  it("stops the old run when a new one starts", async () => {
    const first = stubPool();
    const store = useRunStore();
    store.poolFactory = first.createPool;
    const abandoned = store.start(SOURCE);
    await tick();

    const second = stubPool();
    store.poolFactory = second.createPool;
    void store.start({ ...SOURCE, filename: "other.xml" });
    await tick();
    await abandoned;

    // The run the visitor walked away from must not still be burning workers.
    expect(first.cancel).toHaveBeenCalledTimes(1);
    expect(store.source?.filename).toBe("other.xml");
    expect(store.state).toBe("running");
  });

  it("ignores an abandoned run that answers after a new one has started", async () => {
    const first = stubPool();
    const store = useRunStore();
    store.poolFactory = first.createPool;
    const abandoned = store.start(SOURCE);
    await tick();

    const second = stubPool();
    store.poolFactory = second.createPool;
    void store.start({ ...SOURCE, filename: "other.xml" });
    await tick();

    // The abandoned pool answers late, with its own model's numbers.
    first.started("geneDeletion");
    first.finished("geneDeletion", 904, 39.5);
    first.resolve(new Map([["geneDeletion", rows(904)]]));
    await abandoned;
    await tick();

    expect(store.state).toBe("running");
    expect(store.results.size).toBe(0);
    expect(store.tables["geneDeletion"]!.rows).toBe(0);
    expect(store.source?.filename).toBe("other.xml");
  });

  it("stops the clock of a new run only when that run ends", async () => {
    vi.useFakeTimers();
    const first = stubPool();
    const store = useRunStore();
    store.poolFactory = first.createPool;
    const abandoned = store.start(SOURCE);
    await vi.advanceTimersByTimeAsync(0);

    const second = stubPool();
    store.poolFactory = second.createPool;
    void store.start({ ...SOURCE, filename: "other.xml" });
    await vi.advanceTimersByTimeAsync(0);

    first.resolve(new Map());
    await abandoned;
    await vi.advanceTimersByTimeAsync(2000);
    // The abandoned run's finally must not have killed the live run's clock.
    expect(store.elapsedSeconds).toBeGreaterThanOrEqual(1.5);
    vi.useRealTimers();
  });

  it("stops the run when it is reset", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    const running = store.start(SOURCE);
    await tick();
    store.reset();
    await running;
    expect(pool.cancel).toHaveBeenCalledTimes(1);
    expect(store.state).toBe("idle");
  });

  it("reports how many workers the run actually used", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    useSettingsStore().workers = 8;
    void store.start(SOURCE);
    await tick();
    // Four tables, so a fifth worker would have nothing to do.
    expect(store.workersUsed).toBe(4);
    expect(store.workersChosen).toBe(8);
  });

  it("tracks each table of each arithmetic separately when both are asked for", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    useSettingsStore().arithmetic = "both";
    void store.start(SOURCE);
    await tick();

    expect(Object.keys(store.tables)).toHaveLength(8);
    pool.started("fva");
    pool.finished("fva", 95, 1);
    pool.started("fva:exact");
    expect(store.tables["fva"]!.state).toBe("done");
    expect(store.tables["fva:exact"]!.state).toBe("running");
    expect(store.tables["fva:exact"]!.mode).toBe("exact");
    expect(store.tables["fva:exact"]!.table).toBe("fva");
  });

  it("tracks four tables when one arithmetic is asked for", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    void store.start(SOURCE);
    await tick();
    expect(Object.keys(store.tables)).toEqual([
      "objective",
      "fva",
      "reactionDeletion",
      "geneDeletion",
    ]);
  });

  it("can be reset and run again", async () => {
    const pool = stubPool();
    const store = useRunStore();
    store.poolFactory = pool.createPool;
    const running = store.start(SOURCE);
    await tick();
    pool.resolve(new Map([["objective", rows(1)]]));
    await running;
    expect(store.state).toBe("done");

    store.reset();
    expect(store.state).toBe("idle");
    expect(store.results.size).toBe(0);
    expect(store.source).toBeNull();
    expect(store.tables["fva"]!.state).toBe("waiting");

    const again = stubPool();
    store.poolFactory = again.createPool;
    void store.start(SOURCE);
    await tick();
    expect(store.state).toBe("running");
  });
});
