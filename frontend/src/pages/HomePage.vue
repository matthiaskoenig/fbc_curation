<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";

import DropZone from "../components/DropZone.vue";
import WorkerCount from "../components/WorkerCount.vue";
import ExampleList from "../components/ExampleList.vue";
import UrlField from "../components/UrlField.vue";
import { loadExample, loadFromFile, loadFromUrl } from "../model/load";
import { type ModelSource, SourceError, entryFromQuery } from "../model/source";
import { useRunStore } from "../stores/run";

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
    </p>

    <div class="mt-10 space-y-10">
      <DropZone @file="(file) => open(() => loadFromFile(file))" />

      <div class="grid gap-10 sm:grid-cols-2">
        <div>
          <h2 class="text-sm font-semibold text-slate-700 dark:text-slate-200">From a link</h2>
          <p class="mt-1 mb-3 text-xs text-slate-500 dark:text-slate-400">
            The host has to permit reads from another site, which not every one does.
          </p>
          <UrlField :busy="busy" @submit="(url) => open(() => loadFromUrl(url))" />
        </div>

        <div>
          <h2 class="text-sm font-semibold text-slate-700 dark:text-slate-200">Or an example</h2>
          <p class="mt-1 mb-3 text-xs text-slate-500 dark:text-slate-400">
            These ship with the page, so they open without a network request.
          </p>
          <ExampleList @choose="(id) => open(() => loadExample(id))" />
        </div>
      </div>
    </div>

    <p
      v-if="reason !== null"
      role="alert"
      class="mt-8 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
    >
      {{ reason }}
    </p>

    <div
      v-if="source !== null"
      class="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <p class="text-sm text-slate-700 dark:text-slate-200">
        <span class="font-medium">{{ source.filename }}</span>
        <span class="text-slate-500 dark:text-slate-400">
          &middot; {{ kilobytes(source.text) }} &middot; {{ source.origin }}
        </span>
      </p>
      <div class="flex items-center gap-4">
        <WorkerCount />
        <button
          type="button"
          class="rounded-md bg-frog-600 px-4 py-2 text-sm font-medium text-white hover:bg-frog-700 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500"
          @click="compute()"
        >
          Compute the FROG tables
        </button>
      </div>
    </div>
  </section>
</template>
