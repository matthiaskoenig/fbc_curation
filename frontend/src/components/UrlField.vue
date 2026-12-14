<script setup lang="ts">
import { ref } from "vue";

const emit = defineEmits<{ submit: [url: string] }>();
defineProps<{ busy?: boolean }>();

const url = ref("");
</script>

<template>
  <form class="flex gap-2" @submit.prevent="emit('submit', url.trim())">
    <label class="sr-only" for="model-url">Link to an SBML model</label>
    <input
      id="model-url"
      v-model="url"
      type="url"
      inputmode="url"
      spellcheck="false"
      placeholder="https://example.org/model.xml"
      class="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-frog-500 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
    />
    <button
      type="submit"
      :disabled="busy || url.trim() === ''"
      class="shrink-0 rounded-md bg-frog-600 px-4 py-2 text-sm font-medium text-white hover:bg-frog-700 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 disabled:cursor-not-allowed disabled:opacity-40"
    >
      Fetch
    </button>
  </form>
</template>
