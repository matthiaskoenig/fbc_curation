<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onMounted } from "vue";
import { useRouter } from "vue-router";

import RunProgress from "../components/RunProgress.vue";
import TableTabs, { type Tab } from "../components/TableTabs.vue";
import { tabsFor } from "./tabs";
import { useRunStore } from "../stores/run";

const router = useRouter();
const run = useRunStore();
const { state, source } = storeToRefs(run);

// There is nothing to run without a model, and the page carries no model across a reload:
// the only honest thing to do with a direct link to /run is send the visitor to the door.
onMounted(() => {
  if (source.value === null) {
    void router.replace({ name: "home" });
    return;
  }
  if (state.value === "idle") {
    void run.start(source.value);
  }
});

/**
 * The objective's optimum, which the deletion tables are drawn against.
 *
 * It comes from the objective table the same run produced, so the drawing compares a model
 * with itself rather than with a number from anywhere else.
 */
const optimum = computed<number | undefined>(() => {
  const value = run.results.get("objective")?.[0]?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
});

/** A tab per task of the run, built where it can be tested on its own. */
const tabs = computed<Tab[]>(() => tabsFor(run.tables, run.results, optimum.value));

function again(): void {
  if (source.value !== null) {
    void run.start(source.value);
  }
}
</script>

<template>
  <section v-if="source !== null" class="mx-auto max-w-5xl px-6 py-12">
    <div class="flex flex-wrap items-baseline justify-between gap-4">
      <h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
        FROG tables
      </h1>
      <p class="text-sm text-slate-500 dark:text-slate-400">{{ source.filename }}</p>
    </div>

    <RunProgress class="mt-8" />

    <TableTabs v-if="state === 'done'" class="mt-10" :tabs="tabs" />

    <div v-if="state === 'failed' || state === 'cancelled'" class="mt-6 flex gap-3">
      <button
        type="button"
        class="rounded-md bg-frog-600 px-4 py-2 text-sm font-medium text-white hover:bg-frog-700 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500"
        @click="again"
      >
        Run it again
      </button>
      <button
        type="button"
        class="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-400 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:border-slate-700 dark:text-slate-200"
        @click="
          run.reset();
          router.push({ name: 'home' });
        "
      >
        Open another model
      </button>
    </div>
  </section>
</template>
