<script setup lang="ts">
import { EXAMPLES } from "../model/load";

const emit = defineEmits<{ choose: [id: string] }>();

const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;
</script>

<template>
  <ul class="divide-y divide-slate-200 dark:divide-slate-800">
    <li v-for="example in EXAMPLES" :key="example.id">
      <button
        :data-example="example.id"
        type="button"
        class="flex w-full items-baseline justify-between gap-4 py-2.5 text-left text-sm hover:text-frog-700 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:hover:text-frog-300"
        @click="emit('choose', example.id)"
      >
        <span class="font-medium text-slate-800 dark:text-slate-200">{{ example.name }}</span>
        <span class="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {{ megabytes(example.bytes) }}
        </span>
      </button>
    </li>
  </ul>
</template>
