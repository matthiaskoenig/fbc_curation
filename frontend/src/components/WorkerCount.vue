<script setup lang="ts">
import { useSettingsStore } from "../stores/settings";

const settings = useSettingsStore();

// One per logical core would leave the page nothing to run on, and past eight the workers
// compete rather than add. The visitor can still pick any of them.
const CHOICES = [1, 2, 3, 4, 5, 6, 7, 8];
</script>

<template>
  <label class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
    Workers
    <select
      v-model.number="settings.workers"
      class="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 tabular-nums focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
    >
      <option v-for="count in CHOICES" :key="count" :value="count">{{ count }}</option>
    </select>
  </label>
</template>
