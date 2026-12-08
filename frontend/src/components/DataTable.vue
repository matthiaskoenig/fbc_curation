<script setup lang="ts">
import { DownloadIcon } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import type { Cell, Row } from "../engine/engine";
import { save, toTsv } from "../model/tsv";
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
    /**
     * What the table is saved as when it is downloaded. Without one no download is
     * offered: a file called "untitled" helps nobody.
     */
    filename?: string;
  }>(),
  { rowHeight: 32, viewportHeight: 480, reference: undefined, filename: undefined },
);

/**
 * The whole table as tab separated text, ready to be saved.
 *
 * Every row, not the ones the filter happens to show: what a person saves is the table the
 * engine produced, and the filter is a way of looking at it rather than a way of cutting
 * it down.
 */
const tsv = computed(() => toTsv(props.rows, props.columns));

/** Saves the whole table under the name the run gave it. */
function saveTable(): void {
  if (props.filename !== undefined) {
    save(props.filename, tsv.value);
  }
}

/** What a column is keyed and sorted by when two of them read the same value. */
const idOf = (column: Column): string => column.id ?? column.key;

/**
 * The magnitude below which a value is zero as far as a FROG report is concerned.
 *
 * It is the absolute tolerance the FROG specification compares two reports at, so two
 * values that differ by less than this are the same answer. A solver that works to a tight
 * tolerance answers zero as a residual of a few times 1e-9, and a scale that took such a
 * residual for the smallest real value in the table would span thirteen decades and press
 * every actual flux into a band at one end.
 */
const ZERO_BELOW = 1e-6;

/** A finite number, or nothing. Strings from the module are read as numbers here. */
function numberOf(value: Cell | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * How many significant digits a value is shown at.
 *
 * A solver answers in full double precision, and 0.8739215069684306 in a column of ninety
 * five such numbers is a wall rather than a figure. Six digits is past any tolerance a FROG
 * comparison uses, and the exact value stays in the cell's title.
 */
const DIGITS = 6;

/** The value as the reader sees it: short enough to scan, with nothing rounded away. */
function shown(value: Cell | undefined): string {
  const number = numberOf(value);
  if (number === null) {
    return value === null || value === undefined ? "" : String(value);
  }
  if (Number.isInteger(number) && Math.abs(number) < 1e15) {
    return String(number);
  }
  // toPrecision keeps an exponent where one is needed, so a flux of 1e-9 stays a flux of
  // 1e-9 rather than becoming 0.000000.
  return String(Number(number.toPrecision(DIGITS)));
}

/** The exact value, for the cell's title, when the shown one is not the whole of it. */
function exact(value: Cell | undefined): string | undefined {
  const full = value === null || value === undefined ? "" : String(value);
  return full !== "" && full !== shown(value) ? full : undefined;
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
  let largest = 0;
  let smallest = Infinity;
  for (const row of props.rows) {
    for (const key of [column.key, column.to]) {
      const value = key === undefined ? null : numberOf(row[key]);
      if (value !== null) {
        low = Math.min(low, value);
        high = Math.max(high, value);
        largest = Math.max(largest, Math.abs(value));
        if (Math.abs(value) > ZERO_BELOW) {
          smallest = Math.min(smallest, Math.abs(value));
        }
      }
    }
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    return null;
  }
  // A table where every value is zero still needs a width to divide by. The floor sits a
  // decade under the smallest flux the table holds that is not a residual, so that flux is
  // drawn away from zero instead of on top of it. A table whose every value is a residual
  // falls back to its own smallest, so it still has a scale.
  const top = largest === 0 ? 1 : largest;
  const bottom = Number.isFinite(smallest) ? smallest : top;
  const floor = Math.max(bottom / 10, top / 1e9);
  return { low, high, top, decades: Math.log10(top / floor), floor };
});

/**
 * A value on the scale, from -1 to 1, through a sign preserving logarithm.
 *
 * A flux table holds exchange bounds of a thousand beside ordinary fluxes of a hundredth.
 * Drawn linearly the bounds take the whole width and every other reaction collapses onto
 * zero, which is the one thing this column exists to prevent. The logarithm keeps the sign,
 * sends zero to zero and the largest value in the table to one, and leaves the orders of
 * magnitude between them legible. The header says the scale is logarithmic, because a
 * reader who took it for linear would read ratios off it that are not there.
 */
function onScale(value: number): number {
  const scale = rangeScale.value;
  if (scale === null || value === 0) {
    return 0;
  }
  if (scale.decades <= 0) {
    return Math.sign(value);
  }
  const decades = Math.log10(Math.abs(value) / scale.floor) / scale.decades;
  return Math.sign(value) * Math.min(1, Math.max(0, decades));
}

/** Where a value sits on the shared scale, as a percentage of its width. */
function atPercent(value: number): number {
  const scale = rangeScale.value;
  if (scale === null) {
    return 0;
  }
  // A table whose values have one sign only uses the whole width for that sign, rather
  // than leaving half the track empty.
  const from = scale.low < 0 ? -1 : 0;
  const to = scale.high > 0 ? 1 : 0;
  return to === from ? 0 : ((onScale(value) - from) / (to - from)) * 100;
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
  // A lethal deletion still gets a stub: drawn as nothing it would read as a row the page
  // had not finished, and the colour is what has to say the objective died.
  const percent = Math.max(2, Math.min(1, Math.max(0, share)) * 100);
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
      <p data-count class="ml-auto text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {{ count }}
      </p>
      <button
        v-if="filename !== undefined"
        :data-download="filename"
        type="button"
        :title="`Save this table as ${filename}`"
        class="flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400 focus:outline-2 focus:outline-offset-1 focus:outline-frog-500 dark:border-slate-700 dark:text-slate-200 dark:hover:border-slate-600"
        @click="saveTable()"
      >
        <DownloadIcon class="size-3.5" />
        TSV
      </button>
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
              :class="
                column.numeric && (column.render ?? 'text') === 'text' ? 'text-right' : 'text-left'
              "
            >
              <button
                :data-sort="idOf(column)"
                type="button"
                class="w-full px-3 py-2 text-xs font-semibold text-slate-600 hover:text-frog-700 focus:outline-2 focus:-outline-offset-2 focus:outline-frog-500 dark:text-slate-300 dark:hover:text-frog-300"
                :class="
                  column.numeric && (column.render ?? 'text') === 'text'
                    ? 'text-right'
                    : 'text-left'
                "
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
                  :title="`${shown(row[column.key])} to ${shown(column.to ? row[column.to] : null)}`"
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

              <template v-else
                ><span data-cell :title="exact(row[column.key])">{{
                  shown(row[column.key])
                }}</span></template
              >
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
