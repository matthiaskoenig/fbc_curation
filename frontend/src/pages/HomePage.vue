<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";

import ArithmeticChoice from "../components/ArithmeticChoice.vue";
import DropZone from "../components/DropZone.vue";
import WorkerCount from "../components/WorkerCount.vue";
import ExampleList from "../components/ExampleList.vue";
import UrlField from "../components/UrlField.vue";
import { loadExample, loadFromFile, loadFromUrl } from "../model/load";
import { type ModelSource, SourceError, entryFromQuery } from "../model/source";
import { useRunStore } from "../stores/run";
import { CLI_DOCS_URL, DOCS_URL } from "../build";

const router = useRouter();
const run = useRunStore();

const source = ref<ModelSource | null>(null);
const reason = ref<string | null>(null);
const busy = ref(false);

/** Runs one of the loaders and keeps whichever of a model or a reason came back. */
async function open(load: () => Promise<ModelSource>): Promise<void> {
  busy.value = true;
  reason.value = null;
  source.value = null;
  try {
    source.value = await load();
  } catch (error) {
    reason.value =
      error instanceof SourceError ? error.message : `That could not be opened: ${String(error)}`;
  } finally {
    busy.value = false;
  }
}

// A link can carry a model: ?url= or ?example=, both before the hash so they survive hash
// routing. Acting on it here means a shared link opens the model with no further clicks.
onMounted(() => {
  const entry = entryFromQuery(window.location.search);
  if (entry?.kind === "url") {
    void open(() => loadFromUrl(entry.url));
  } else if (entry?.kind === "example") {
    void open(() => loadExample(entry.id));
  }
});

/** Hands the model to the run, which the run page starts when it opens. */
function compute(): void {
  if (source.value === null) {
    return;
  }
  run.reset();
  run.source = source.value;
  void router.push({ name: "run" });
}

const kilobytes = (text: string) => `${Math.round(new Blob([text]).size / 1024)} kB`;
</script>

<template>
  <section class="mx-auto max-w-5xl px-6 py-14">
    <h1 class="text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
      Curate a constraint based model
    </h1>
    <p class="mt-3 max-w-prose text-slate-600 dark:text-slate-300">
      Open an SBML model with the fbc package and this page computes its four FROG tables: the
      objective value, flux variability, and single reaction and gene deletions. The whole analysis
      runs here, in your browser.
      <a :href="DOCS_URL" data-docs class="text-frog-700 hover:underline dark:text-frog-300"
        >What a FROG report is, and how to read it.</a
      >
    </p>

    <!-- Step 1 -->
    <section data-step="model" class="mt-12">
      <h2
        class="flex items-baseline gap-2.5 text-lg font-semibold text-slate-900 dark:text-slate-100"
      >
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-full bg-frog-600 text-sm font-semibold text-white"
          >1</span
        >
        Provide a model
      </h2>

      <div class="mt-5 space-y-8 border-l border-slate-200 pl-8 dark:border-slate-800">
        <DropZone @file="(file) => open(() => loadFromFile(file))" />

        <div class="grid grid-cols-1 gap-8 sm:grid-cols-2">
          <div>
            <h3 class="text-sm font-semibold text-slate-700 dark:text-slate-200">From a link</h3>
            <p class="mt-1 mb-3 text-xs text-slate-500 dark:text-slate-400">
              The host has to permit reads from another site, which not every one does.
            </p>
            <UrlField :busy="busy" @submit="(url) => open(() => loadFromUrl(url))" />
          </div>

          <div>
            <h3 class="text-sm font-semibold text-slate-700 dark:text-slate-200">Or an example</h3>
            <p class="mt-1 mb-3 text-xs text-slate-500 dark:text-slate-400">
              These ship with the page, so they open without a network request.
            </p>
            <ExampleList @choose="(id) => open(() => loadExample(id))" />
          </div>
        </div>

        <p
          v-if="reason !== null"
          role="alert"
          class="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
        >
          {{ reason }}
        </p>

        <p
          v-if="source !== null"
          data-opened
          class="rounded-md border border-frog-200 bg-frog-50 px-4 py-3 text-sm text-slate-700 dark:border-frog-800 dark:bg-frog-950/30 dark:text-slate-200"
        >
          <span class="font-medium">{{ source.filename }}</span>
          <span class="text-slate-500 dark:text-slate-400">
            &middot; {{ kilobytes(source.text) }} &middot; {{ source.origin }}
          </span>
        </p>
      </div>
    </section>

    <!-- Step 2 -->
    <section data-step="run" class="mt-12">
      <h2
        class="flex items-baseline gap-2.5 text-lg font-semibold text-slate-900 dark:text-slate-100"
      >
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
          :class="
            source === null
              ? 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              : 'bg-frog-600 text-white'
          "
          >2</span
        >
        Run the analysis
      </h2>

      <div
        class="mt-5 border-l border-slate-200 pl-8 dark:border-slate-800"
        :class="source === null ? 'opacity-60' : ''"
      >
        <div class="grid items-start gap-8 sm:grid-cols-2">
          <ArithmeticChoice />
          <WorkerCount />
        </div>

        <div class="mt-8 flex flex-wrap items-center gap-4">
          <button
            data-compute
            type="button"
            :disabled="source === null"
            class="rounded-md bg-frog-600 px-4 py-2 text-sm font-medium text-white hover:bg-frog-700 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700"
            @click="compute()"
          >
            Compute the FROG tables
          </button>
          <p v-if="source === null" class="text-sm text-slate-500 dark:text-slate-400">
            Open a model first.
          </p>
        </div>

        <!-- A cobrapy report cannot be produced in a page: cobrapy is Python, and this page
             has no Python in it. Saying where it can be produced is more use than silence. -->
        <p
          data-cobrapy
          class="mt-8 max-w-prose rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        >
          This page runs the fbc-core engine. A cobrapy report, and a comparison of the two, is
          produced from the command line with <code class="font-mono">runfrog</code>; the
          <a :href="CLI_DOCS_URL" class="text-frog-700 hover:underline dark:text-frog-300"
            >documentation</a
          >
          shows how to install it and what the options are.
        </p>
      </div>
    </section>
  </section>
</template>
