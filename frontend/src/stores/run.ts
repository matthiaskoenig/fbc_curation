import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Arithmetic, ModelShape, Row, TableName } from "../engine/engine";
import {
  CancelledError,
  type Pool,
  createPool,
  describeModel,
  effectiveWorkers,
  spawnWorker,
} from "../engine/pool";
import { type RunTask, planFor } from "../engine/plan";
import type { ModelSource } from "../model/source";
import { useSettingsStore } from "./settings";

export type RunState = "idle" | "running" | "done" | "failed" | "cancelled";

/** What one table is doing, and what it has produced so far. */
export type TableProgress = {
  table: TableName;
  mode: Arithmetic;
  state: "waiting" | "running" | "done" | "stopped";
  /** Rows answered so far. */
  rows: number;
  /** Rows this table will have, known from the model's description before the run. */
  planned: number;
  /**
   * Worker seconds its finished pieces took.
   *
   * Worker seconds, not wall seconds: several pieces of one table run at once, so this adds
   * up to more than the run has lasted. It is the right thing to divide rows by, because
   * what it measures is what one row of this table costs.
   */
  seconds: number;
  /** Pieces finished, and how many there are. */
  piecesDone: number;
  pieces: number;
};

/**
 * How long this table still needs, in worker seconds, or null while nothing is measured yet.
 *
 * The estimate is this table's own measured rate, never a rate carried over from another:
 * a row of the variability table costs about twice a row of a deletion table on the models
 * measured, and a good deal more than that on some.
 */
export function remainingSeconds(entry: TableProgress): number | null {
  if (entry.state === "done" || entry.state === "stopped") {
    return 0;
  }
  if (entry.rows === 0 || entry.seconds === 0) {
    return null;
  }
  const perRow = entry.seconds / entry.rows;
  return Math.max(0, entry.planned - entry.rows) * perRow;
}

/** How a pool is made. Held in the store so a test can supply one it drives by hand. */
export type PoolFactory = (options: { workers: number; spawn: () => Worker }) => Pool;

/**
 * One entry per table, keyed the way the pool keys its finished tables.
 *
 * Keyed by the table rather than by the task: a table is split into pieces across workers,
 * and a display with a row per piece would show thirty bars where there are four tables. A
 * run in both arithmetics still has two of each, because the key carries the arithmetic.
 */
const waiting = (plan: RunTask[]): Record<string, TableProgress> => {
  const entries: Record<string, TableProgress> = {};
  for (const task of plan) {
    const entry = (entries[task.resultId] ??= {
      table: task.table,
      mode: task.mode,
      state: "waiting",
      rows: 0,
      planned: 0,
      seconds: 0,
      piecesDone: 0,
      pieces: 0,
    });
    entry.planned += task.rows;
    entry.pieces += 1;
  }
  return entries;
};

export const useRunStore = defineStore("run", () => {
  const state = ref<RunState>("idle");
  const source = ref<ModelSource | null>(null);
  const tables = ref(waiting(planFor("float")));
  const results = ref(new Map<string, Row[]>());
  const reason = ref<string | null>(null);
  const elapsedSeconds = ref(0);
  /** What the visitor asked for, and what the run could actually use. */
  const workersChosen = ref(0);
  const workersUsed = ref(0);

  /** Swapped in tests; the page leaves it alone. */
  const poolFactory = ref<PoolFactory>(createPool);
  /** How the run learns what the model holds. Swapped in tests, as the pool is. */
  const describe = ref<(modelText: string) => Promise<ModelShape>>(describeModel);

  let pool: Pool | null = null;
  let ticking: ReturnType<typeof setInterval> | null = null;
  /**
   * Which run is the current one.
   *
   * A run the visitor walked away from keeps going until its workers are torn down, and its
   * continuation still holds references to everything here. Without this, a stale run writes
   * one model's numbers into another model's page, which a reader cannot detect.
   */
  let generation = 0;
  /** What `reset()` empties the table list back to: the shape of the run just asked for. */
  let lastChoice: "float" | "exact" | "both" = "float";
  /**
   * Whether the visitor asked to stop before there was a pool to stop.
   *
   * A run describes the model before it plans, and in that moment there are no workers and
   * no pool, so `cancel()` has nothing to tear down. Without this the Cancel button did
   * nothing at all for as long as the description took, and the run went on to start every
   * worker the visitor had just declined.
   */
  let cancelRequested = false;

  function stopTicking(): void {
    if (ticking !== null) {
      clearInterval(ticking);
      ticking = null;
    }
  }

  function reset(): void {
    generation += 1;
    cancelRequested = false;
    stopTicking();
    // Whatever was running is no longer wanted. Dropping the handle without this would leave
    // its workers running with nothing able to stop them.
    pool?.cancel();
    pool = null;
    state.value = "idle";
    source.value = null;
    tables.value = waiting(planFor(lastChoice));
    results.value = new Map();
    reason.value = null;
    elapsedSeconds.value = 0;
    workersChosen.value = 0;
    workersUsed.value = 0;
  }

  async function start(modelSource: ModelSource): Promise<void> {
    reset();

    const mine = generation;
    source.value = modelSource;
    state.value = "running";

    const startedAt = Date.now();
    ticking = setInterval(() => {
      elapsedSeconds.value = (Date.now() - startedAt) / 1000;
    }, 100);

    const settings = useSettingsStore();
    lastChoice = settings.arithmetic;
    workersChosen.value = settings.workers;

    // What the run will cost, before any of it is paid: the engine lists the rows each table
    // will have, so the page can split them across workers and say how far along it is. One
    // read of the document and no linear programme, which is why it is affordable here.
    let shape;
    try {
      shape = await describe.value(modelSource.text);
    } catch (error) {
      if (mine !== generation) {
        return;
      }
      stopTicking();
      state.value = "failed";
      reason.value = error instanceof Error ? error.message : String(error);
      stop(() => true);
      return;
    }
    if (mine !== generation) {
      return;
    }
    if (cancelRequested) {
      // The visitor stopped the run while the model was being described. Nothing has been
      // computed, so this is the same outcome as cancelling a run that had started: no
      // workers are made, and none of the tables claims to have done anything.
      stopCancelled();
      return;
    }

    const plan = planFor(settings.arithmetic, shape, settings.workers);
    tables.value = waiting(plan);
    workersUsed.value = effectiveWorkers(settings.workers, plan.length);
    // Which table each piece belongs to, so a piece's event lands on its table's row.
    const belongsTo = new Map(plan.map((task) => [task.id, task.resultId]));
    const mine_ = poolFactory.value({ workers: settings.workers, spawn: spawnWorker });
    pool = mine_;

    try {
      const rows = await mine_.run(modelSource.text, plan, (event) => {
        const entry = tables.value[belongsTo.get(event.task) ?? ""];
        if (mine !== generation || entry === undefined) {
          return;
        }
        if (event.kind === "started") {
          // A table is running from the moment its first piece is, and stays running until
          // its last piece is in: pieces of one table overlap, so a later `started` must not
          // undo what an earlier `finished` recorded.
          if (entry.state === "waiting") {
            entry.state = "running";
          }
        } else if (event.kind === "finished") {
          entry.rows += event.rows;
          entry.seconds += event.seconds;
          entry.piecesDone += 1;
          if (entry.piecesDone === entry.pieces) {
            entry.state = "done";
          }
        }
      });
      if (mine !== generation) {
        return;
      }
      results.value = rows;
      state.value = "done";
    } catch (error) {
      if (mine !== generation) {
        return;
      }
      // A cancelled run keeps nothing: the tables that finished are real, but a report made
      // of some of them is not, and showing them would invite reading it as one.
      if (error instanceof CancelledError) {
        results.value = new Map();
        state.value = "cancelled";
        reason.value = null;
        // Nothing was kept, so no table may go on saying it is running, and none may keep
        // a check and a row count over rows that have just been thrown away.
        stop(() => true);
      } else {
        state.value = "failed";
        reason.value = error instanceof Error ? error.message : String(error);
        // The tables that finished keep their check: beside the error, which table got
        // through is what tells a reader where it broke. The rest stopped.
        stop((entry) => entry.state !== "done");
      }
    } finally {
      // A superseded run must not stop the live run's clock or drop its pool handle.
      if (mine === generation) {
        stopTicking();
        elapsedSeconds.value = (Date.now() - startedAt) / 1000;
        pool = null;
      }
    }
  }

  /** Mark every table the predicate picks as stopped: it is not running and never finished. */
  function stop(picked: (entry: TableProgress) => boolean): void {
    for (const entry of Object.values(tables.value)) {
      if (picked(entry)) {
        entry.state = "stopped";
        entry.rows = 0;
        entry.seconds = 0;
        entry.piecesDone = 0;
      }
    }
  }

  /** Ends the run as cancelled: nothing computed, nothing claimed, the clock stopped. */
  function stopCancelled(): void {
    stopTicking();
    results.value = new Map();
    state.value = "cancelled";
    reason.value = null;
    stop(() => true);
  }

  function cancel(): void {
    cancelRequested = true;
    pool?.cancel();
    // No pool yet means the run is still describing the model. The description finishes in
    // its own worker either way - it is a read of the document, not an analysis - and `start`
    // throws the answer away, but the page says so now rather than when it comes back.
    if (pool === null && state.value === "running") {
      stopCancelled();
    }
  }

  const finished = computed(() => state.value === "done");

  /** Rows answered across every table, and how many there will be. */
  const rowsDone = computed(() =>
    Object.values(tables.value).reduce((sum, entry) => sum + entry.rows, 0),
  );
  const rowsPlanned = computed(() =>
    Object.values(tables.value).reduce((sum, entry) => sum + entry.planned, 0),
  );

  /**
   * About how much longer the run has, in wall seconds, or null while nothing is measured.
   *
   * Each table's remaining work is its own rows times its own measured cost per row. The sum
   * is worker seconds, which the workers get through together, so it is divided by how many
   * there are. That last step is why the number is honest rather than optimistic: a run on
   * one worker is told it will take as long as it will.
   */
  const secondsRemaining = computed<number | null>(() => {
    if (state.value !== "running") {
      return null;
    }
    let work = 0;
    for (const entry of Object.values(tables.value)) {
      const left = remainingSeconds(entry);
      // Every table has to be measured before any number is shown. A sum over the measured
      // ones alone is an estimate of part of the run presented as the whole of it, and it is
      // wrong the one way that matters: too low, so a visitor told "a moment" waits a
      // minute. The pieces are interleaved for this reason, so every table finishes one
      // early and the wait for a whole estimate is a moment rather than a table.
      if (left === null) {
        return null;
      }
      work += left;
    }
    return work / Math.max(1, workersUsed.value);
  });

  return {
    state,
    source,
    tables,
    results,
    reason,
    elapsedSeconds,
    secondsRemaining,
    rowsDone,
    rowsPlanned,
    workersChosen,
    workersUsed,
    finished,
    poolFactory,
    describe,
    start,
    cancel,
    reset,
  };
});
