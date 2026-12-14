<script setup lang="ts">
import { RouterLink, RouterView } from "vue-router";

import { BookOpenIcon } from "@lucide/vue";

import AppFooter from "./components/AppFooter.vue";
import FrogIcon from "./components/FrogIcon.vue";
import ThemeToggle from "./components/ThemeToggle.vue";
import { DOCS_URL } from "./build";
</script>

<template>
  <div
    class="flex min-h-full flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100"
  >
    <header class="border-b border-slate-200 dark:border-slate-800">
      <div class="mx-auto flex max-w-5xl items-center gap-3 px-6 py-3">
        <RouterLink
          :to="{ name: 'home' }"
          class="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-frog-700 focus:outline-2 focus:outline-offset-2 focus:outline-frog-500 dark:text-frog-300"
        >
          <FrogIcon class="h-7 w-auto shrink-0 text-slate-900 dark:text-slate-100" />
          FROG
        </RouterLink>
        <p class="hidden flex-1 text-sm text-slate-500 sm:block dark:text-slate-400">
          reproducible curation, computed in your browser
        </p>
        <a
          :href="DOCS_URL"
          data-testid="header-docs"
          class="ml-auto flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-slate-600 hover:text-frog-700 focus:outline-2 focus:outline-offset-1 focus:outline-frog-500 dark:text-slate-300 dark:hover:text-frog-300"
        >
          <BookOpenIcon class="size-4" />
          <span class="sr-only sm:not-sr-only">Documentation</span>
        </a>
        <ThemeToggle />
      </div>
    </header>

    <main class="flex-1"><RouterView /></main>

    <AppFooter />
  </div>
</template>
