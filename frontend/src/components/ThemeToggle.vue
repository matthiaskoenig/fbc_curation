<script setup lang="ts">
import { useSettingsStore } from "../stores/settings";
import type { Theme } from "../theme";

const settings = useSettingsStore();

const CHOICES: { value: Theme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];
</script>

<template>
  <label class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
    <span class="sr-only">Colour theme</span>
    <select
      v-model="settings.theme"
      class="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
    >
      <option v-for="choice in CHOICES" :key="choice.value" :value="choice.value">
        {{ choice.label }}
      </option>
    </select>
  </label>
</template>
