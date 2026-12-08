<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";

import RunProgress from "../components/RunProgress.vue";
import ArithmeticPick from "../components/ArithmeticPick.vue";
import ComparisonView from "../components/ComparisonView.vue";
import TableTabs, { type Tab } from "../components/TableTabs.vue";
import { arithmeticsIn, comparisonFor, tabsFor } from "./tabs";
import { ARCHIVE_ISSUE_URL } from "../build";
import type { Arithmetic } from "../engine/engine";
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

/** The arithmetics this run produced, which is what there is to choose between. */
const arithmetics = computed(() => arithmeticsIn(run.tables));

/**
 * Which arithmetic the tables show.
 *
 * Floating point unless the run did not produce it, so the first thing a reader sees is
 * the ordinary answer, with the other one a click away rather than a second set of tabs.
 */
const picked = ref<Arithmetic>("float");
watch(
  arithmetics,
  (available) => {
    if (!available.includes(picked.value)) {
      picked.value = available[0] ?? "float";
    }
  },
  { immediate: true },
);

/** The two arithmetics held against each other, or null when only one ran. */
const comparison = computed(() => comparisonFor(run.tables, run.results));

/** Which tab is open, so the arithmetic choice can be hidden where it has no meaning. */
const openTab = ref("");

/**
 * One tab per table, plus the comparison when there is something to compare.
 *
 * One tab per table and not one per task: the same four questions answered twice are two
 * answers to one question, not eight questions.
 */
const tabs = computed<Tab[]>(() => {
  const tables = tabsFor(
    run.tables,
    run.results,
    picked.value,
    optimum.value,
    source.value?.filename,
  );
  return comparison.value === null
    ? tables
    : [
        ...tables,
        {
          key: "comparison",
          label: "Comparison",
          rows: null,
          columns: [],
          custom: true,
        },
      ];
});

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

    <TableTabs v-if="state === 'done'" v-model:active="openTab" class="mt-10" :tabs="tabs">
      <template #toolbar>
        <!-- Which arithmetic the tables show. Not on the comparison tab, which shows both. -->
        <ArithmeticPick
          v-if="arithmetics.length > 1 && openTab !== 'comparison'"
          v-model="picked"
          :choices="arithmetics"
        />
      </template>
      <template #panel>
        <ComparisonView v-if="comparison !== null" class="pt-6" :comparison="comparison" />
      </template>
    </TableTabs>

    <!-- The tables are what this page has: it can hand them over as they came from the
         engine. A FROG archive is the format's files, its metadata and a manifest, and
         that is assembled once, in the engine, rather than a second time here. -->
    <p
      v-if="state === 'done'"
      data-archive
      class="mt-6 max-w-prose text-xs text-slate-500 dark:text-slate-400"
    >
      Each table saves as TSV from its own tab, exactly as the engine returned it. A whole FROG
      report as an OMEX archive is not offered yet: the archive is being built in
      <a :href="ARCHIVE_ISSUE_URL" class="text-frog-700 hover:underline dark:text-frog-300"
        >fbc-core</a
      >, so that Rust, Python and this page all write the same one. Until then the
      <code class="font-mono">runfrog</code> command line tool writes it.
    </p>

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
