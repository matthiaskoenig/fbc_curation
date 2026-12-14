<script setup lang="ts">
import { MonitorIcon, MoonIcon, SunIcon } from "@lucide/vue";
import type { Component } from "vue";

import { useSettingsStore } from "../stores/settings";
import type { Theme } from "../theme";

const settings = useSettingsStore();

/** Three choices, drawn rather than named: the control is small and sits in the header. */
const CHOICES: { value: Theme; label: string; icon: Component }[] = [
  { value: "light", label: "Light theme", icon: SunIcon },
  { value: "dark", label: "Dark theme", icon: MoonIcon },
  { value: "system", label: "Follow the system theme", icon: MonitorIcon },
];
</script>

<template>
  <div
    role="group"
    aria-label="Colour theme"
    class="flex items-center gap-0.5 rounded-md border border-slate-200 p-0.5 dark:border-slate-800"
  >
    <button
      v-for="choice in CHOICES"
      :key="choice.value"
      :data-theme="choice.value"
      type="button"
      :aria-label="choice.label"
      :title="choice.label"
      :aria-pressed="settings.theme === choice.value"
      class="rounded p-1.5 focus:outline-2 focus:outline-offset-1 focus:outline-frog-500"
      :class="
        settings.theme === choice.value
          ? 'bg-frog-100 text-frog-800 dark:bg-frog-700/30 dark:text-frog-200'
          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
      "
      @click="settings.theme = choice.value"
    >
      <component :is="choice.icon" class="size-4" />
    </button>
  </div>
</template>
