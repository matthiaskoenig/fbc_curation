<script setup lang="ts">
import { storeToRefs } from "pinia";

import type { TableName } from "../engine/engine";
import { useRunStore } from "../stores/run";

const run = useRunStore();
const { state, tables, reason, elapsedSeconds, workersChosen, workersUsed } = storeToRefs(run);

/** What each table is called on the page. The keys are the module's, these are the reader's. */
const LABELS: Record<TableName, string> = {
  objective: "objective",
  fva: "flux variability",
  reactionDeletion: "reaction deletion",
  geneDeletion: "gene deletion",
};

const ORDER = Object.keys(LABELS) as TableName[];

/**
 * Seconds, to one decimal under a minute and as minutes above it.
 *
 * There is no percentage anywhere. The module reports a table as finished or not, with
 * nothing in between, so a bar would be an invention and a visitor would read it as fact.
 */
/** "1 row", "95 rows". A count the page gets wrong reads as a count it did not check. */
function rowCount(rows: number): string {
  return `${rows} row${rows === 1 ? "" : "s"}`;
}

function duration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds.toFixed(1)} s`;
  }
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${Math.round(seconds - minutes * 60)} s`;
}
</script>

<template>
  <section>
    <p
      v-if="state === 'failed'"
      role="alert"
      class="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
    >
      {{ reason }}
    </p>

    <template v-else>
      <ul class="divide-y divide-slate-200 dark:divide-slate-800">
        <li
          v-for="table in ORDER"
          :key="table"
          :data-table="table"
          class="flex items-baseline justify-between gap-4 py-2.5 text-sm"
        >
          <span class="flex items-baseline gap-2">
            <span
              class="inline-block h-2 w-2 shrink-0 self-center rounded-full"
              :class="{
                'bg-slate-300 dark:bg-slate-700': tables[table].state === 'waiting',
                'animate-pulse bg-frog-500': tables[table].state === 'running',
                'bg-frog-600': tables[table].state === 'done',
              }"
            />
            <span class="text-slate-800 dark:text-slate-200">{{ LABELS[table] }}</span>
          </span>

          <span class="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <template v-if="tables[table].state === 'done'">
              {{ rowCount(tables[table].rows) }} &middot; {{ duration(tables[table].seconds) }}
            </template>
            <template v-else-if="tables[table].state === 'running'">running</template>
            <template v-else>waiting</template>
          </span>
        </li>
      </ul>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-4">
        <p class="text-xs text-slate-500 dark:text-slate-400">
          {{ workersUsed }} worker{{ workersUsed === 1 ? "" : "s"
          }}<template v-if="workersUsed < workersChosen">, one per table</template>
          <template v-if="state === 'running' || state === 'done'">
            &middot; {{ duration(elapsedSeconds) }}
          </template>
          <template v-if="state === 'cancelled'">&middot; cancelled, nothing was kept</template>
        </p>

        <button
          v-if="state === 'running'"
          data-cancel
          type="button"
          class="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-slate-400 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:border-slate-700 dark:text-slate-200 dark:hover:border-slate-600"
          @click="run.cancel()"
        >
          Cancel
        </button>
      </div>
    </template>
  </section>
</template>
