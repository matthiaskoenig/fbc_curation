<script setup lang="ts">
import { ref } from "vue";

const emit = defineEmits<{ file: [file: File] }>();

const over = ref(false);
const input = ref<HTMLInputElement | null>(null);

function take(files: FileList | null): void {
  const file = files?.[0];
  if (file !== undefined) {
    emit("file", file);
  }
}

function onDrop(event: DragEvent): void {
  over.value = false;
  take(event.dataTransfer?.files ?? null);
}
</script>

<template>
  <div
    class="rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors"
    :class="
      over
        ? 'border-frog-500 bg-frog-50 dark:bg-frog-700/10'
        : 'border-slate-300 dark:border-slate-700'
    "
    @dragover.prevent="over = true"
    @dragleave="over = false"
    @drop.prevent="onDrop"
  >
    <p class="text-sm text-slate-600 dark:text-slate-300">
      Drop an SBML document here, or
      <button
        type="button"
        class="font-medium text-frog-700 underline decoration-frog-300 underline-offset-2 hover:text-frog-600 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:text-frog-300"
        @click="input?.click()"
      >
        choose a file
      </button>
    </p>
    <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
      It stays in your browser. Nothing is uploaded.
    </p>
    <!-- Archives are accepted by the picker so that one is refused with an explanation
         rather than silently filtered out, leaving the visitor wondering. -->
    <input
      ref="input"
      type="file"
      accept=".xml,.sbml,.omex,.zip"
      class="sr-only"
      @change="take(($event.target as HTMLInputElement).files)"
    />
  </div>
</template>
