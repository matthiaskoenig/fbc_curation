<script setup lang="ts">
import { CheckIcon, LoaderIcon, TriangleAlertIcon } from "@lucide/vue";
import { computed } from "vue";

import { COMPARISON_ISSUE_URL } from "../build";
import { ABSOLUTE_TOLERANCE, RELATIVE_TOLERANCE } from "../model/compare";
import type { RunComparison } from "../pages/tabs";

const props = defineProps<{ comparison: RunComparison }>();

const left = computed(() => props.comparison.left);
const right = computed(() => props.comparison.right);

/** A value as the reader sees it, at the precision the rest of the page uses. */
function shown(value: unknown): string {
  if (value === null || value === undefined) {
    return "-";
  }
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return String(value);
  }
  return Number.isInteger(number) ? String(number) : String(Number(number.toPrecision(6)));
}

// Written the way the specification writes them, rather than as 0.000001.
const absoluteTolerance = ABSOLUTE_TOLERANCE.toExponential();
const relativeTolerance = RELATIVE_TOLERANCE.toExponential();

/** "1 row", "95 rows". A count the page gets wrong reads as a count it did not check. */
const rowCount = (rows: number): string => `${rows} row${rows === 1 ? "" : "s"}`;

/** A difference in the form a reader of a tolerance reads it. */
const apart = (absolute: number | undefined, relative: number | undefined): string =>
  absolute === undefined
    ? ""
    : `${shown(absolute)} absolute, ${shown((relative ?? 0) * 100)}% relative`;
</script>

<template>
  <section>
    <p
      data-verdict
      class="flex items-start gap-2.5 rounded-md border px-4 py-3 text-sm"
      :class="
        comparison.agree === true
          ? 'border-frog-200 bg-frog-50 text-slate-700 dark:border-frog-800 dark:bg-frog-950/30 dark:text-slate-200'
          : comparison.agree === false
            ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100'
            : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
      "
    >
      <CheckIcon v-if="comparison.agree === true" class="mt-0.5 size-4 shrink-0 text-frog-600" />
      <TriangleAlertIcon
        v-else-if="comparison.agree === false"
        class="mt-0.5 size-4 shrink-0 text-amber-600"
      />
      <LoaderIcon v-else class="mt-0.5 size-4 shrink-0 animate-spin text-slate-400" />
      <span v-if="comparison.agree === true">
        {{ left }} and {{ right }} agree on every table, within the tolerances the FROG
        specification compares reports at.
      </span>
      <span v-else-if="comparison.agree === false">
        {{ left }} and {{ right }} differ. The rows below are where, and by how much.
      </span>
      <span v-else>Still computing. Nothing differs in the tables finished so far.</span>
    </p>

    <ul class="mt-6 space-y-6">
      <li v-for="table in comparison.tables" :key="table.table" :data-table="table.table">
        <div class="flex items-baseline justify-between gap-4">
          <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {{ table.label }}
          </h3>
          <p class="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <template v-if="!table.ready">waiting</template>
            <template v-else-if="table.agree">
              {{ rowCount(table.compared) }} compared &middot; no difference
            </template>
            <template v-else>
              {{ rowCount(table.compared) }} compared &middot; {{ table.differenceCount }} differ{{
                table.differenceCount === 1 ? "s" : ""
              }}
            </template>
          </p>
        </div>

        <div
          v-if="table.ready && !table.agree"
          class="mt-2 overflow-hidden rounded-md border border-slate-200 dark:border-slate-800"
        >
          <table class="w-full table-fixed text-sm">
            <thead class="bg-slate-50 dark:bg-slate-900">
              <tr class="text-left text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th class="px-3 py-2">row</th>
                <th class="px-3 py-2">column</th>
                <th class="px-3 py-2 text-right">{{ left }}</th>
                <th class="px-3 py-2 text-right">{{ right }}</th>
                <th class="px-3 py-2 text-right">apart</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              <tr
                v-for="difference in table.differences"
                :key="`${difference.key}:${difference.column}`"
                data-difference
                class="text-slate-700 dark:text-slate-200"
              >
                <td class="truncate px-3 py-1.5">{{ difference.key }}</td>
                <td class="truncate px-3 py-1.5">
                  {{ difference.column === "" ? "the row itself" : difference.column }}
                </td>
                <td class="truncate px-3 py-1.5 text-right tabular-nums">
                  {{ shown(difference.left) }}
                </td>
                <td class="truncate px-3 py-1.5 text-right tabular-nums">
                  {{ shown(difference.right) }}
                </td>
                <td class="truncate px-3 py-1.5 text-right text-xs tabular-nums">
                  {{ apart(difference.absolute, difference.relative) }}
                </td>
              </tr>
            </tbody>
          </table>
          <p
            v-if="table.differenceCount > table.differences.length"
            class="border-t border-slate-200 px-3 py-1.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400"
          >
            The first {{ table.differences.length }} of {{ table.differenceCount }}. Save both
            tables to see them all.
          </p>
        </div>
      </li>
    </ul>

    <p data-compare-note class="mt-6 max-w-prose text-xs text-slate-500 dark:text-slate-400">
      Two values are the same answer when they are within
      <code class="font-mono">{{ absoluteTolerance }}</code> absolute plus
      <code class="font-mono">{{ relativeTolerance }}</code> relative of each other, which is what
      the FROG specification says under "Treating numeric values". A status is compared exactly,
      because no tolerance forgives an answer that changed from optimal to infeasible.
      <template v-if="comparison.brought"
        >{{ right }} came out of the archive that was opened, and is compared table by table against
        what this page computed.</template
      >
      <template v-else>This holds two tables this page computed against each other.</template>
      The verdict over whole reports, with their metadata and severities, is being built in
      <a :href="COMPARISON_ISSUE_URL" class="text-frog-700 hover:underline dark:text-frog-300"
        >fbc-core</a
      >.
    </p>
  </section>
</template>
