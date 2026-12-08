<script setup lang="ts">
import { computed } from "vue";

import {
  APP_COMMIT,
  APP_VERSION,
  COMMIT_URL,
  DOCS_URL,
  DOI_URL,
  LAB_URL,
  RELEASE_URL,
  REPOSITORY_URL,
} from "../build";

/** The commit in the short form git itself prints. */
const shortCommit = computed(() => APP_COMMIT.slice(0, 7));
</script>

<template>
  <footer class="mt-auto border-t border-slate-200 dark:border-slate-800">
    <div class="mx-auto max-w-5xl px-6 py-5 text-xs text-slate-500 dark:text-slate-400">
      <p>
        FROG
        <a
          :href="RELEASE_URL(APP_VERSION)"
          data-testid="footer-release"
          class="text-frog-700 hover:underline dark:text-frog-300"
          >{{ APP_VERSION }}</a><template v-if="APP_COMMIT !== ''">
          (<a
            :href="COMMIT_URL(APP_COMMIT)"
            data-testid="footer-commit"
            class="text-frog-700 hover:underline dark:text-frog-300"
            >{{ shortCommit }}</a
          >)</template
        >
        is developed on
        <a
          :href="REPOSITORY_URL"
          data-testid="footer-github"
          class="text-frog-700 hover:underline dark:text-frog-300"
          >GitHub</a
        >
        (MIT) in the
        <a :href="LAB_URL" class="text-frog-700 hover:underline dark:text-frog-300"
          >lab of Matthias König</a
        >. The
        <a
          :href="DOCS_URL"
          data-testid="footer-docs"
          class="text-frog-700 hover:underline dark:text-frog-300"
          >documentation</a
        >
        explains the FROG analysis and its files. If you use it in your work, cite
        <a
          :href="DOI_URL"
          data-testid="footer-doi"
          class="text-frog-700 hover:underline dark:text-frog-300"
          >the Zenodo DOI</a
        >.
      </p>
      <p class="mt-1">
        &copy; 2020-2026 Matthias König &middot; Nothing you open here leaves your browser.
      </p>
    </div>
  </footer>
</template>
