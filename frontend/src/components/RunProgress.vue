<script setup lang="ts">
import { CheckIcon, CircleDashedIcon, CircleSlashIcon, LoaderIcon } from "@lucide/vue";
import FrogIcon from "./FrogIcon.vue";
import { storeToRefs } from "pinia";
import { computed } from "vue";

import type { TableName } from "../engine/engine";
import { remainingSeconds, useRunStore } from "../stores/run";

const run = useRunStore();
const {
  state,
  tables,
  reason,
  elapsedSeconds,
  secondsRemaining,
  rowsDone,
  rowsPlanned,
  workersChosen,
  workersUsed,
} = storeToRefs(run);

/** What each table is called on the page. The keys are the module's, these are the reader's. */
const LABELS: Record<TableName, string> = {
  objective: "objective",
  fva: "flux variability",
  reactionDeletion: "reaction deletion",
  geneDeletion: "gene deletion",
};

/**
 * One row per table, in the order the plan put them.
 *
 * A run in both arithmetics has two of each table, so the rows come from the store's table
 * list rather than from the four table names.
 */
const rows = computed(() =>
  Object.entries(tables.value).map(([id, progress]) => ({
    id,
    ...progress,
    percent: fraction(progress.rows, progress.planned),
    left: remainingSeconds(progress),
  })),
);

/**
 * How far along the run is: rows answered, out of rows the model has.
 *
 * Rows rather than tables, because the engine is asked for each table in pieces and answers
 * a piece at a time. The denominator is not a guess: the engine lists the reactions and the
 * gene products before the run starts, so the page knows how many rows there will be before
 * it has any of them.
 */
const percent = computed(() => fraction(rowsDone.value, rowsPlanned.value));

function fraction(done: number, planned: number): number {
  return planned === 0 ? 0 : Math.min(100, (done / planned) * 100);
}

/** "1 row", "95 rows". A count the page gets wrong reads as a count it did not check. */
function rowCount(rows: number): string {
  return `${rows} row${rows === 1 ? "" : "s"}`;
}

/** Seconds, to one decimal under a minute and as minutes above it. */
function duration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds.toFixed(1)} s`;
  }
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${Math.round(seconds - minutes * 60)} s`;
}

/**
 * How much longer, in words, rounded to what the number is actually worth.
 *
 * A measured rate over a few dozen rows does not justify a tenth of a second, and a reader
 * who is told "about 2 min" and waits 1 min 50 has been told the truth. Under five seconds
 * it says so without a number at all: by the time it were read it would be over.
 */
function remaining(seconds: number): string {
  if (seconds < 5) {
    return "a moment";
  }
  if (seconds < 20) {
    return `about ${Math.round(seconds)} s`;
  }
  if (seconds < 60) {
    // Past twenty seconds the single second is below what a measured rate is worth, and a
    // round number reads as the estimate it is rather than as a countdown.
    return `about ${Math.round(seconds / 5) * 5} s`;
  }
  const minutes = seconds / 60;
  if (minutes < 10) {
    const half = Math.round(minutes * 2) / 2;
    return `about ${half} min`;
  }
  return `about ${Math.round(minutes)} min`;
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
      <div
        v-if="state === 'running' || state === 'done'"
        data-progress
        role="progressbar"
        :aria-valuenow="rowsDone"
        aria-valuemin="0"
        :aria-valuemax="rowsPlanned"
        :aria-label="`${rowsDone} of ${rowsPlanned} rows computed`"
        class="mb-7"
      >
        <div class="relative">
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              data-progress-fill
              class="h-full rounded-full bg-frog-600 transition-[width] duration-300 ease-out"
              :style="{ width: `${percent}%` }"
            />
          </div>
          <!-- The frog rides at the head of what is done, and hops while there is more to
               come. It is decoration over a bar that already carries the number. -->
          <span
            data-frog
            aria-hidden="true"
            class="absolute bottom-0 -translate-x-1/2 text-frog-700 transition-[left] duration-300 ease-out dark:text-frog-300"
            :class="state === 'running' ? 'animate-hop' : ''"
            :style="{ left: `${percent}%` }"
          >
            <FrogIcon class="size-5" />
          </span>
        </div>
        <p
          class="mt-1.5 flex flex-wrap justify-between gap-x-4 text-xs text-slate-500 tabular-nums dark:text-slate-400"
        >
          <span>{{ rowsDone }} of {{ rowsPlanned }} rows</span>
          <!-- The estimate appears once there is something to base it on, and not before:
               a number offered before the first piece landed would be a guess wearing the
               clothes of a measurement. -->
          <span v-if="state === 'running'" data-remaining>
            <template v-if="secondsRemaining !== null">
              {{ remaining(secondsRemaining) }} left
            </template>
            <template v-else>estimating how long this will take</template>
          </span>
        </p>
      </div>

      <ul class="divide-y divide-slate-200 dark:divide-slate-800">
        <li
          v-for="row in rows"
          :key="row.id"
          :data-table="row.id"
          class="flex items-baseline justify-between gap-4 py-2.5 text-sm"
        >
          <span class="flex items-baseline gap-2">
            <!-- A check is a claim that the table is finished, so only a finished one
                 carries it; the others say what they are instead. -->
            <span :data-state="row.state" class="shrink-0 self-center">
              <CheckIcon
                v-if="row.state === 'done'"
                class="size-4 text-frog-600 dark:text-frog-400"
                aria-label="finished"
              />
              <LoaderIcon
                v-else-if="row.state === 'running'"
                class="size-4 animate-spin text-frog-500"
                aria-label="running"
              />
              <CircleSlashIcon
                v-else-if="row.state === 'stopped'"
                class="size-4 text-slate-400 dark:text-slate-600"
                aria-label="stopped"
              />
              <CircleDashedIcon
                v-else
                class="size-4 text-slate-300 dark:text-slate-700"
                aria-label="waiting"
              />
            </span>
            <span class="text-slate-800 dark:text-slate-200">{{ LABELS[row.table] }}</span>
            <!-- A table being computed shows how far along it is. Its rows are asked for in
                 pieces, so this is rows answered over rows the table has, not an animation
                 standing in for a number the page does not have. -->
            <span
              v-if="row.state === 'running'"
              data-working
              aria-hidden="true"
              class="mt-2 block h-1 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            >
              <span
                class="block h-full rounded-full bg-frog-500 transition-[width] duration-300 ease-out"
                :class="row.rows === 0 ? 'w-1/3 animate-working' : ''"
                :style="row.rows === 0 ? undefined : { width: `${row.percent}%` }"
              />
            </span>
            <!-- Floating point is the ordinary case and goes unlabelled; exact arithmetic
                 is the choice worth naming on the row it applies to. -->
            <span
              v-if="row.mode === 'exact'"
              class="rounded-sm bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >exact</span
            >
          </span>

          <span class="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <template v-if="row.state === 'done'">
              {{ rowCount(row.rows) }} &middot; {{ duration(row.seconds) }}
            </template>
            <template v-else-if="row.state === 'running'">
              {{ row.rows }} of {{ row.planned
              }}<template v-if="row.left !== null">
                &middot; {{ remaining(row.left / Math.max(1, workersUsed)) }}
              </template>
            </template>
            <template v-else-if="row.state === 'stopped'">stopped</template>
            <template v-else>{{ rowCount(row.planned) }} to do</template>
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
