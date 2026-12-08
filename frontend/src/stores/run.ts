import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Row, TableName } from "../engine/engine";
import {
  CancelledError,
  type Pool,
  createPool,
  effectiveWorkers,
  spawnWorker,
} from "../engine/pool";
import { planFor } from "../engine/plan";
import type { ModelSource } from "../model/source";
import { useSettingsStore } from "./settings";

export type RunState = "idle" | "running" | "done" | "failed" | "cancelled";

/** What one table is doing, and what it produced once it is finished. */
export type TableProgress = {
  state: "waiting" | "running" | "done";
  rows: number;
  seconds: number;
};

/** How a pool is made. Held in the store so a test can supply one it drives by hand. */
export type PoolFactory = (options: { workers: number; spawn: () => Worker }) => Pool;

const waiting = (): Record<TableName, TableProgress> => ({
  objective: { state: "waiting", rows: 0, seconds: 0 },
  fva: { state: "waiting", rows: 0, seconds: 0 },
  reactionDeletion: { state: "waiting", rows: 0, seconds: 0 },
  geneDeletion: { state: "waiting", rows: 0, seconds: 0 },
});

export const useRunStore = defineStore("run", () => {
  const state = ref<RunState>("idle");
  const source = ref<ModelSource | null>(null);
  const tables = ref(waiting());
  const results = ref(new Map<string, Row[]>());
  const reason = ref<string | null>(null);
  const elapsedSeconds = ref(0);
  /** What the visitor asked for, and what the run could actually use. */
  const workersChosen = ref(0);
  const workersUsed = ref(0);

  /** Swapped in tests; the page leaves it alone. */
  const poolFactory = ref<PoolFactory>(createPool);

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

  function stopTicking(): void {
    if (ticking !== null) {
      clearInterval(ticking);
      ticking = null;
    }
  }

  function reset(): void {
    generation += 1;
    stopTicking();
    // Whatever was running is no longer wanted. Dropping the handle without this would leave
    // its workers running with nothing able to stop them.
    pool?.cancel();
    pool = null;
    state.value = "idle";
    source.value = null;
    tables.value = waiting();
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
    const plan = planFor();
    workersChosen.value = settings.workers;
    workersUsed.value = effectiveWorkers(settings.workers, plan.length);
    const mine_ = poolFactory.value({ workers: settings.workers, spawn: spawnWorker });
    pool = mine_;

    try {
      const rows = await mine_.run(modelSource.text, plan, (event) => {
        const table = event.task as TableName;
        if (mine !== generation || !(table in tables.value)) {
          return;
        }
        if (event.kind === "started") {
          tables.value[table] = { state: "running", rows: 0, seconds: 0 };
        } else if (event.kind === "finished") {
          tables.value[table] = { state: "done", rows: event.rows, seconds: event.seconds };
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
      } else {
        state.value = "failed";
        reason.value = error instanceof Error ? error.message : String(error);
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

  function cancel(): void {
    pool?.cancel();
  }

  const finished = computed(() => state.value === "done");

  return {
    state,
    source,
    tables,
    results,
    reason,
    elapsedSeconds,
    workersChosen,
    workersUsed,
    finished,
    poolFactory,
    start,
    cancel,
    reset,
  };
});
