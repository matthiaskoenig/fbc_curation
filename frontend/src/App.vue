<script setup lang="ts">
import { RouterLink, RouterView } from "vue-router";

import ThemeToggle from "./components/ThemeToggle.vue";
</script>

<template>
  <div
    class="flex min-h-full flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100"
  >
    <header class="border-b border-slate-200 dark:border-slate-800">
      <div class="mx-auto flex max-w-5xl items-center gap-3 px-6 py-4">
        <RouterLink
          :to="{ name: 'home' }"
          class="text-lg font-semibold tracking-tight text-frog-700 dark:text-frog-300"
        >
          FROG
        </RouterLink>
        <p class="flex-1 text-sm text-slate-500 dark:text-slate-400">
          reproducible curation, computed in your browser
        </p>
        <ThemeToggle />
      </div>
    </header>

    <main class="flex-1"><RouterView /></main>

    <footer class="border-t border-slate-200 dark:border-slate-800">
      <p class="mx-auto max-w-5xl px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
        Nothing you open here leaves your browser.
      </p>
    </footer>
  </div>
</template>
