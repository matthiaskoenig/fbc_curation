<script setup lang="ts" generic="T extends Tab">
import { ref, watch } from "vue";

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
};

const props = defineProps<{ tabs: T[] }>();

const active = ref(props.tabs[0]?.key ?? "");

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
  <div>
    <div
      role="tablist"
      class="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800"
    >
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

    <div v-for="tab in tabs" :key="tab.key" role="tabpanel">
      <template v-if="active === tab.key">
        <DataTable
          v-if="tab.rows !== null"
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
