<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type { Cell, Row } from "../engine/engine";
import type { Column } from "../types/table";

const props = withDefaults(
  defineProps<{
    rows: Row[];
    columns: Column[];
    /** Fixed, because windowing over variable heights needs a measurement pass this does not do. */
    rowHeight?: number;
    /** How tall the scrolling area is. A prop so a test can give the component a viewport. */
    viewportHeight?: number;
  }>(),
  { rowHeight: 32, viewportHeight: 480 },
);

/** Rendered above and below the visible slice, so a fast scroll does not show a gap. */
const OVERSCAN = 6;

/** The scrolling element, so a new ordering can put the visitor back at the top of it. */
const viewport = ref<HTMLElement | null>(null);

const filter = ref("");
const sortKey = ref<string | null>(null);
const descending = ref(false);
const scrollTop = ref(0);

/**
 * What a cell reads as.
 *
 * `null` is nothing at all, never the word "null" or a zero: an unsolved row has to look
 * unsolved. A key a row does not carry reads the same way, so a column the module stops
 * returning leaves a blank rather than "undefined".
 */
function text(value: Cell | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

const filtered = computed(() => {
  const needle = filter.value.trim().toLowerCase();
  if (needle === "") {
    return props.rows;
  }
  return props.rows.filter((row) =>
    props.columns.some((column) => text(row[column.key]).toLowerCase().includes(needle)),
  );
});

const sorted = computed(() => {
  const key = sortKey.value;
  if (key === null) {
    return filtered.value;
  }
  const column = props.columns.find((candidate) => candidate.key === key);
  const numeric = column?.numeric === true;
  const direction = descending.value ? -1 : 1;

  // A missing value is not a small one. It sorts last whichever way the column is pointing,
  // so a solver that could not answer never looks like a solver that answered zero.
  return [...filtered.value].sort((left, right) => {
    const a = left[key];
    const b = right[key];
    const aMissing = a === null || a === undefined;
    const bMissing = b === null || b === undefined;
    if (aMissing || bMissing) {
      return aMissing && bMissing ? 0 : aMissing ? 1 : -1;
    }
    if (numeric) {
      return (Number(a) - Number(b)) * direction;
    }
    return String(a).localeCompare(String(b)) * direction;
  });
});

const first = computed(() => Math.max(0, Math.floor(scrollTop.value / props.rowHeight) - OVERSCAN));

const visible = computed(() => {
  const fits = Math.ceil(props.viewportHeight / props.rowHeight) + OVERSCAN * 2;
  return sorted.value.slice(first.value, first.value + fits);
});

const above = computed(() => first.value * props.rowHeight);
const below = computed(() =>
  Math.max(0, (sorted.value.length - first.value - visible.value.length) * props.rowHeight),
);

/**
 * Puts the visitor back at the first row.
 *
 * Resetting only this component's idea of where it is would leave the element itself where
 * it was: the spacer above collapses, the one below grows by the same amount, the content
 * height does not change, so the browser has no reason to move it. The visitor is then
 * looking at the spacer, and the table appears empty until they scroll by hand.
 */
function toTop(): void {
  scrollTop.value = 0;
  if (viewport.value !== null) {
    viewport.value.scrollTop = 0;
  }
}

function sortBy(key: string): void {
  if (sortKey.value === key) {
    descending.value = !descending.value;
  } else {
    sortKey.value = key;
    descending.value = false;
  }
  toTop();
}

watch(filter, toTop);

function onScroll(event: Event): void {
  scrollTop.value = (event.target as HTMLElement).scrollTop;
}

const count = computed(() =>
  filtered.value.length === props.rows.length
    ? `${props.rows.length} row${props.rows.length === 1 ? "" : "s"}`
    : `${filtered.value.length} of ${props.rows.length}`,
);
</script>

<template>
  <div>
    <div class="flex flex-wrap items-center justify-between gap-3 pb-3">
      <label class="flex items-center gap-2">
        <span class="sr-only">Filter the rows</span>
        <input
          v-model="filter"
          data-filter
          type="search"
          placeholder="Filter"
          class="w-56 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-frog-500 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </label>
      <p data-count class="text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {{ count }}
      </p>
    </div>

    <div
      ref="viewport"
      data-viewport
      class="overflow-auto rounded-md border border-slate-200 dark:border-slate-800"
      :style="{ maxHeight: `${viewportHeight}px` }"
      @scroll="onScroll"
    >
      <table class="w-full table-fixed border-collapse text-sm">
        <thead class="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900">
          <tr>
            <th
              v-for="column in columns"
              :key="column.key"
              scope="col"
              :style="{ width: `${100 / columns.length}%` }"
              class="border-b border-slate-200 p-0 dark:border-slate-800"
              :class="column.numeric ? 'text-right' : 'text-left'"
            >
              <button
                :data-sort="column.key"
                type="button"
                @click="sortBy(column.key)"
                class="w-full px-3 py-2 text-xs font-semibold text-slate-600 hover:text-frog-700 focus:outline-2 focus:-outline-offset-2 focus:outline-frog-500 dark:text-slate-300 dark:hover:text-frog-300"
                :class="column.numeric ? 'text-right' : 'text-left'"
              >
                {{ column.label }}
                <span aria-hidden="true" class="text-slate-400">{{
                  sortKey === column.key ? (descending ? "↓" : "↑") : ""
                }}</span>
              </button>
            </th>
          </tr>
        </thead>

        <tbody>
          <tr v-if="above > 0" data-spacer :style="{ height: `${above}px` }" aria-hidden="true">
            <td :colspan="columns.length" class="p-0" />
          </tr>

          <tr
            v-for="(row, at) in visible"
            :key="first + at"
            class="border-b border-slate-100 last:border-0 dark:border-slate-800/60"
            :style="{ height: `${rowHeight}px` }"
          >
            <td
              v-for="column in columns"
              :key="column.key"
              class="truncate px-3 text-slate-700 dark:text-slate-200"
              :class="column.numeric ? 'text-right tabular-nums' : 'text-left'"
            >
              {{ text(row[column.key]) }}
            </td>
          </tr>

          <tr v-if="below > 0" data-spacer :style="{ height: `${below}px` }" aria-hidden="true">
            <td :colspan="columns.length" class="p-0" />
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
