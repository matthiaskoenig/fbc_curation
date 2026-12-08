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
    /**
     * What a `fraction` column draws against, normally the objective's optimum. Without
     * one the largest value in the column is used, which is the same number whenever one
     * deletion leaves the objective untouched.
     */
    reference?: number;
  }>(),
  { rowHeight: 32, viewportHeight: 480, reference: undefined },
);

/** What a column is keyed and sorted by when two of them read the same value. */
const idOf = (column: Column): string => column.id ?? column.key;

/** A finite number, or nothing. Strings from the module are read as numbers here. */
function numberOf(value: Cell | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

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
    props.columns.some(
      (column) =>
        (column.render ?? "text") === "text" &&
        text(row[column.key]).toLowerCase().includes(needle),
    ),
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

/**
 * The scale every `range` column is drawn on.
 *
 * One scale for the whole table rather than one per row: a range drawn to its own width
 * tells you nothing about how it compares with the row above it, which is the question a
 * reader of a flux variability table actually has.
 */
const rangeScale = computed(() => {
  const column = props.columns.find((candidate) => candidate.render === "range");
  if (column === undefined) {
    return null;
  }
  let low = Infinity;
  let high = -Infinity;
  for (const row of props.rows) {
    for (const key of [column.key, column.to]) {
      const value = key === undefined ? null : numberOf(row[key]);
      if (value !== null) {
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    }
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    return null;
  }
  // A table where every row holds the same value still needs a width to draw into.
  const span = high - low;
  return { low, high, span: span === 0 ? 1 : span };
});

/** Where a value sits on the shared scale, as a percentage of its width. */
function atPercent(value: number): number {
  const scale = rangeScale.value;
  if (scale === null) {
    return 0;
  }
  return ((value - scale.low) / scale.span) * 100;
}

/** The geometry of one range bar, or null when the solver gave no range to draw. */
function rangeOf(row: Row, column: Column): { left: number; width: number } | null {
  const from = numberOf(row[column.key]);
  const to = column.to === undefined ? null : numberOf(row[column.to]);
  if (from === null || to === null || rangeScale.value === null) {
    return null;
  }
  const left = atPercent(Math.min(from, to));
  const right = atPercent(Math.max(from, to));
  // A reaction with no variability is a real answer and has to stay visible, so it is
  // drawn as a thin mark rather than as nothing at all.
  return { left, width: Math.max(right - left, 1.5) };
}

/** Where zero falls on the shared scale, when it falls inside it at all. */
const zeroAt = computed(() => {
  const scale = rangeScale.value;
  if (scale === null || scale.low > 0 || scale.high < 0) {
    return null;
  }
  return atPercent(0);
});

/** What a `fraction` column measures against. */
const referenceFor = (column: Column): number | null => {
  if (props.reference !== undefined && Number.isFinite(props.reference)) {
    return props.reference;
  }
  let best: number | null = null;
  for (const row of props.rows) {
    const value = numberOf(row[column.key]);
    if (value !== null) {
      best = best === null ? value : Math.max(best, value);
    }
  }
  return best;
};

/**
 * A value as a share of the reference, with a word for what that share means.
 *
 * The three words are what a curator reads a deletion table for: the deletion changed
 * nothing, it cost something, or it killed the objective.
 */
function fractionOf(
  row: Row,
  column: Column,
): { percent: number; kind: "keeps" | "reduced" | "lethal" } | null {
  const value = numberOf(row[column.key]);
  const reference = referenceFor(column);
  if (value === null || reference === null || reference === 0) {
    return null;
  }
  const share = value / reference;
  const percent = Math.max(0, Math.min(1, share)) * 100;
  const kind = share <= 1e-9 ? "lethal" : share >= 1 - 1e-9 ? "keeps" : "reduced";
  return { percent, kind };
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
              :key="idOf(column)"
              scope="col"
              :style="{ width: `${100 / columns.length}%` }"
              class="border-b border-slate-200 p-0 dark:border-slate-800"
              :class="column.numeric ? 'text-right' : 'text-left'"
            >
              <button
                :data-sort="idOf(column)"
                type="button"
                class="w-full px-3 py-2 text-xs font-semibold text-slate-600 hover:text-frog-700 focus:outline-2 focus:-outline-offset-2 focus:outline-frog-500 dark:text-slate-300 dark:hover:text-frog-300"
                :class="column.numeric ? 'text-right' : 'text-left'"
                @click="sortBy(column.key)"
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
              :key="idOf(column)"
              class="px-3 text-slate-700 dark:text-slate-200"
              :class="[
                column.render === undefined || column.render === 'text' ? 'truncate' : '',
                column.numeric && (column.render ?? 'text') === 'text'
                  ? 'text-right tabular-nums'
                  : 'text-left',
              ]"
            >
              <!-- A deletion against the optimum: full bar means the objective survived
                   it, nothing means it was lethal. -->
              <template v-if="column.render === 'fraction'">
                <span
                  v-if="fractionOf(row, column) !== null"
                  data-bar-cell
                  :title="`${fractionOf(row, column)!.percent.toFixed(1)}% of the optimum`"
                  class="block h-2 w-full overflow-hidden rounded-sm bg-slate-100 dark:bg-slate-800"
                >
                  <span
                    :data-bar="fractionOf(row, column)!.kind"
                    class="block h-full rounded-sm"
                    :class="{
                      'bg-frog-500': fractionOf(row, column)!.kind === 'keeps',
                      'bg-amber-500': fractionOf(row, column)!.kind === 'reduced',
                      'bg-rose-500': fractionOf(row, column)!.kind === 'lethal',
                    }"
                    :style="{ width: `${fractionOf(row, column)!.percent}%` }"
                  />
                </span>
              </template>

              <!-- A flux range on the scale of the whole table, so two reactions can be
                   compared by looking at them. -->
              <template v-else-if="column.render === 'range'">
                <span
                  v-if="rangeOf(row, column) !== null"
                  data-bar-cell
                  :title="`${text(row[column.key])} to ${text(column.to ? row[column.to] : null)}`"
                  class="relative block h-2 w-full rounded-sm bg-slate-100 dark:bg-slate-800"
                >
                  <span
                    v-if="zeroAt !== null"
                    data-zero
                    class="absolute top-0 bottom-0 w-px bg-slate-300 dark:bg-slate-600"
                    :style="{ left: `${zeroAt}%` }"
                  />
                  <span
                    data-bar="range"
                    class="absolute top-0 bottom-0 rounded-sm bg-frog-500"
                    :style="{
                      left: `${rangeOf(row, column)!.left}%`,
                      width: `${rangeOf(row, column)!.width}%`,
                    }"
                  />
                </span>
              </template>

              <template v-else>{{ text(row[column.key]) }}</template>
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
