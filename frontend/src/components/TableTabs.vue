<script setup lang="ts" generic="T extends Tab">
import { watch } from "vue";

import DataTable from "./DataTable.vue";
import type { Row } from "../engine/engine";
import type { Column } from "../types/table";

/** One tab. `rows` is null while its table has not been computed. */
export type Tab = {
  key: string;
  label: string;
  rows: Row[] | null;
  columns: Column[];
  /** Shown in place of a table while there is none, such as "running" or "waiting". */
  pending?: string;
  /** What a drawn `fraction` column measures against, normally the objective's optimum. */
  reference?: number;
  /** What this table is called when it is downloaded. */
  filename?: string;
  /**
   * True when this tab's panel is the parent's to draw rather than a table of rows, as the
   * comparison between two arithmetics is.
   */
  custom?: boolean;
};

const props = defineProps<{ tabs: T[] }>();

/**
 * Which tab is open.
 *
 * A model rather than private state: the parent decides what else belongs beside the tabs,
 * and that depends on which one is open - the arithmetic to show has no meaning on a tab
 * that shows both.
 */
const active = defineModel<string>("active", { default: "" });

if (active.value === "") {
  active.value = props.tabs[0]?.key ?? "";
}

// A tab that disappears, or a first run that replaces the tabs, must not leave the component
// pointing at a tab that is no longer there.
watch(
  () => props.tabs.map((tab) => tab.key).join(),
  () => {
    if (!props.tabs.some((tab) => tab.key === active.value)) {
      active.value = props.tabs[0]?.key ?? "";
    }
  },
);
</script>

<template>
  <div data-tabs>
    <div
      class="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 dark:border-slate-800"
    >
      <div role="tablist" class="flex flex-wrap gap-1">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          :data-tab="tab.key"
          role="tab"
          type="button"
          :aria-selected="active === tab.key"
          class="-mb-px border-b-2 px-3 py-2 text-sm font-medium focus:outline-2 focus:-outline-offset-2 focus:outline-frog-500"
          :class="
            active === tab.key
              ? 'border-frog-600 text-frog-700 dark:border-frog-400 dark:text-frog-300'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          "
          @click="active = tab.key"
        >
          {{ tab.label }}
        </button>
      </div>

      <!-- Whatever belongs beside the tabs and depends on which one is open. -->
      <div class="pb-1.5"><slot name="toolbar" :active="active" /></div>
    </div>

    <div v-for="tab in tabs" :key="tab.key" role="tabpanel">
      <template v-if="active === tab.key">
        <slot v-if="tab.custom" name="panel" :tab="tab" />
        <DataTable
          v-else-if="tab.rows !== null"
          class="pt-4"
          :rows="tab.rows"
          :columns="tab.columns"
          :reference="tab.reference"
          :filename="tab.filename"
        />
        <p v-else class="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {{ tab.pending ?? "Not computed yet." }}
        </p>
      </template>
    </div>
  </div>
</template>
