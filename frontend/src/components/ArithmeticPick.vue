<script setup lang="ts">
import type { Arithmetic } from "../engine/engine";

defineProps<{ choices: Arithmetic[] }>();

/** Which arithmetic the tables show. */
const picked = defineModel<Arithmetic>({ required: true });

/** What each arithmetic is called where a reader can see it. */
const NAMES: Record<Arithmetic, string> = { float: "Optimization", exact: "Exact" };
</script>

<template>
  <div
    data-arithmetic-pick
    role="group"
    aria-label="Which arithmetic the tables show"
    class="flex items-center gap-0.5 rounded-md border border-slate-200 p-0.5 dark:border-slate-800"
  >
    <button
      v-for="choice in choices"
      :key="choice"
      :data-pick="choice"
      type="button"
      :aria-pressed="picked === choice"
      class="rounded px-2.5 py-1 text-xs font-medium focus:outline-2 focus:outline-offset-1 focus:outline-frog-500"
      :class="
        picked === choice
          ? 'bg-frog-100 text-frog-800 dark:bg-frog-700/30 dark:text-frog-200'
          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
      "
      @click="picked = choice"
    >
      {{ NAMES[choice] }}
    </button>
  </div>
</template>
