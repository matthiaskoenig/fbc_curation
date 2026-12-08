<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onMounted } from "vue";
import { useRouter } from "vue-router";

import RunProgress from "../components/RunProgress.vue";
import TableTabs, { type Tab } from "../components/TableTabs.vue";
import { tabsFor } from "./tabs";
import { ARCHIVE_ISSUE_URL } from "../build";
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
const tabs = computed<Tab[]>(() =>
  tabsFor(run.tables, run.results, optimum.value, source.value?.filename),
);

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
