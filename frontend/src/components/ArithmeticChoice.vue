<script setup lang="ts">
import type { ArithmeticChoice } from "../engine/plan";
import { useSettingsStore } from "../stores/settings";

const settings = useSettingsStore();

/**
 * The three ways to run, and what choosing each one means for the answers.
 *
 * Floating point is first and is the default: it is what every other FROG implementation
 * uses, so a report produced that way compares with one produced anywhere else.
 */
const CHOICES: { value: ArithmeticChoice; label: string; note: string }[] = [
  {
    value: "float",
    label: "Optimization",
    note: "Floating point, as every other FROG implementation uses. Fast.",
  },
  {
    value: "exact",
    label: "Exact",
    note: "Rational arithmetic, with no rounding anywhere. Much slower.",
  },
  {
    value: "both",
    label: "Both",
    note: "Each table twice, so the two can be held side by side.",
  },
];
</script>

<template>
  <fieldset>
    <legend class="text-sm font-medium text-slate-700 dark:text-slate-200">Arithmetic</legend>
    <div class="mt-2 space-y-2">
      <label
        v-for="choice in CHOICES"
        :key="choice.value"
        class="flex cursor-pointer items-start gap-2.5 text-sm"
      >
        <input
          v-model="settings.arithmetic"
          :data-arithmetic="choice.value"
          type="radio"
          name="arithmetic"
          :value="choice.value"
          class="mt-0.5 accent-frog-600"
        />
        <span>
          <span class="text-slate-800 dark:text-slate-100">{{ choice.label }}</span>
          <span class="block text-xs text-slate-500 dark:text-slate-400">{{ choice.note }}</span>
        </span>
      </label>
    </div>
  </fieldset>
</template>
