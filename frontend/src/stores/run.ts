import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Row, TableName } from "../engine/engine";
import { CancelledError, type Pool, createPool, spawnWorker } from "../engine/pool";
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

  /** Swapped in tests; the page leaves it alone. */
  const poolFactory = ref<PoolFactory>(createPool);

  let pool: Pool | null = null;
  let ticking: ReturnType<typeof setInterval> | null = null;

  function stopTicking(): void {
    if (ticking !== null) {
      clearInterval(ticking);
      ticking = null;
    }
  }

  function reset(): void {
    stopTicking();
    pool = null;
    state.value = "idle";
    source.value = null;
    tables.value = waiting();
    results.value = new Map();
    reason.value = null;
    elapsedSeconds.value = 0;
  }

  async function start(modelSource: ModelSource): Promise<void> {
    reset();
    source.value = modelSource;
    state.value = "running";

    const startedAt = Date.now();
    ticking = setInterval(() => {
      elapsedSeconds.value = (Date.now() - startedAt) / 1000;
    }, 100);

    const settings = useSettingsStore();
    pool = poolFactory.value({ workers: settings.workers, spawn: spawnWorker });

    try {
      const rows = await pool.run(modelSource.text, planFor(), (event) => {
        const table = event.task as TableName;
        if (!(table in tables.value)) {
          return;
        }
        if (event.kind === "started") {
          tables.value[table] = { state: "running", rows: 0, seconds: 0 };
        } else if (event.kind === "finished") {
          tables.value[table] = { state: "done", rows: event.rows, seconds: event.seconds };
        }
      });
      results.value = rows;
      state.value = "done";
    } catch (error) {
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
      stopTicking();
      elapsedSeconds.value = (Date.now() - startedAt) / 1000;
      pool = null;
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
    finished,
    poolFactory,
    start,
    cancel,
    reset,
  };
});
