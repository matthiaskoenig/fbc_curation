<script setup lang="ts">
import { useSettingsStore } from "../stores/settings";

const settings = useSettingsStore();

// One per logical core would leave the page nothing to run on, and past eight the workers
// compete rather than add. The visitor can still pick any of them.
const CHOICES = [1, 2, 3, 4, 5, 6, 7, 8];
</script>

<template>
  <div>
    <label for="worker-count" class="text-sm font-medium text-slate-700 dark:text-slate-200"
      >Workers</label
    >
    <p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
      How many pieces are computed at once. Each worker gets its own copy of the engine.
    </p>
    <select
      id="worker-count"
      v-model.number="settings.workers"
      class="mt-2 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-700 tabular-nums focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
    >
      <option v-for="count in CHOICES" :key="count" :value="count">{{ count }}</option>
    </select>
  </div>
</template>
