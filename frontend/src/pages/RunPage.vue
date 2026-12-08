<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";

import RunProgress from "../components/RunProgress.vue";
import ArithmeticPick from "../components/ArithmeticPick.vue";
import ComparisonView from "../components/ComparisonView.vue";
import TableTabs, { type Tab } from "../components/TableTabs.vue";
import { arithmeticsIn, comparisonsFor, tabsFor } from "./tabs";
import { DownloadIcon } from "@lucide/vue";

import { ARCHIVE_ISSUE_URL } from "../build";
import { archiveFilename, saveBytes } from "../model/tsv";
import { archiveToWrite } from "../model/archive";
import { writeArchive } from "../engine/pool";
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

/** What the saved archive is called, which is the model's name with the report's suffix. */
const archiveName = computed(() => archiveFilename(source.value?.filename ?? "model.xml"));

/** True while the archive is being assembled, which is a moment on a large model. */
const saving = ref(false);

/**
 * Hands the whole report over as a COMBINE archive.
 *
 * One directory per arithmetic that ran, each a complete FROG report: the four tables
 * under the format's own column names, the metadata that says what computed them, and a
 * manifest that lets a reader find them. The model goes in beside them, because a report
 * is about one exact file and the archive has to carry it.
 */
async function saveArchive(): Promise<void> {
  const model = source.value;
  if (model === null || saving.value) {
    return;
  }
  saving.value = true;
  try {
    const bytes = await writeArchive(
      archiveToWrite({
        model: model.text,
        filename: model.filename,
        results: run.results,
        reports: arithmetics.value.map((mode) => ({
          curator: mode === "float" ? "fbc-core" : "fbc-core-exact",
          arithmetic: mode,
          suffix: mode === "float" ? "" : `:${mode}`,
        })),
        fractionOfOptimum: 1,
      }),
    );
    saveBytes(archiveName.value, bytes, "application/zip");
  } finally {
    saving.value = false;
  }
}

/**
 * Every pair worth holding against each other: the two arithmetics when both ran, and
 * each arithmetic against each report the opened archive already carried.
 */
const comparisons = computed(() =>
  comparisonsFor(run.tables, run.results, source.value?.reports ?? []),
);

/** Which pair the comparison tab shows. */
const pair = ref(0);
watch(comparisons, (all) => {
  if (pair.value >= all.length) {
    pair.value = 0;
  }
});

/** The pair on show, or null when there is nothing to compare. */
const comparison = computed(() => comparisons.value[pair.value] ?? null);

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
  return comparisons.value.length === 0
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
        <div v-if="comparison !== null" class="pt-6">
          <!-- Which two reports are held against each other. Only when there is a choice:
               one pair needs no picker, and the verdict already names both sides. -->
          <div
            v-if="comparisons.length > 1"
            data-pair
            role="group"
            aria-label="Which two reports to compare"
            class="mb-5 flex flex-wrap items-center gap-0.5 rounded-md border border-slate-200 p-0.5 dark:border-slate-800"
          >
            <button
              v-for="(one, index) in comparisons"
              :key="`${one.left}:${one.right}`"
              :data-pick="index"
              type="button"
              :aria-pressed="pair === index"
              class="rounded px-2.5 py-1 text-xs font-medium focus:outline-2 focus:outline-offset-1 focus:outline-frog-500"
              :class="
                pair === index
                  ? 'bg-frog-100 text-frog-800 dark:bg-frog-700/30 dark:text-frog-200'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              "
              @click="pair = index"
            >
              {{ one.left }} vs {{ one.right }}
            </button>
          </div>
          <ComparisonView :comparison="comparison" />
        </div>
      </template>
    </TableTabs>

    <div v-if="state === 'done'" class="mt-8 border-t border-slate-200 pt-6 dark:border-slate-800">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 class="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Take the report away
          </h2>
          <p class="mt-1 max-w-prose text-xs text-slate-500 dark:text-slate-400">
            A COMBINE archive holding the model and a complete FROG report for every arithmetic that
            ran: the four tables under the format's own column names, the metadata that says what
            computed them, and a manifest. It opens anywhere a FROG archive does,
            <code class="font-mono">runfrog</code> included.
          </p>
        </div>
        <button
          :data-archive-download="archiveName"
          type="button"
          :disabled="saving"
          class="inline-flex shrink-0 items-center gap-2 rounded-md bg-frog-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-frog-700 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 disabled:opacity-60"
          @click="saveArchive()"
        >
          <DownloadIcon class="size-4" />
          {{ saving ? "Packing..." : "OMEX archive" }}
        </button>
      </div>
      <p data-archive class="mt-3 max-w-prose text-xs text-slate-500 dark:text-slate-400">
        Each table also saves on its own as TSV, from its tab. The archive is written here for now;
        it is being built once in
        <a :href="ARCHIVE_ISSUE_URL" class="text-frog-700 hover:underline dark:text-frog-300"
          >fbc-core</a
        >
        so that Rust, Python and this page share one writer rather than three that drift apart.
      </p>
    </div>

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
