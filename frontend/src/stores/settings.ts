import { defineStore } from "pinia";
import { ref, watch } from "vue";

import type { ArithmeticChoice } from "../engine/plan";
import { type Theme, applyTheme } from "../theme";

/** Where the settings live. One key, one object, so a change is one write. */
export const SETTINGS_KEY = "runfrog.settings";

/** More than this and workers compete for cores rather than adding anything. */
const MOST_WORKERS = 8;

const THEMES: Theme[] = ["light", "dark", "system"];
const ARITHMETICS: ArithmeticChoice[] = ["float", "exact", "both"];

/**
 * How many workers to run unless the visitor says otherwise.
 *
 * One below the number of logical cores, so the page itself keeps a core and progress keeps
 * moving while the run is going. A browser that will not say how many cores it has gets one
 * worker, which is slow but never oversubscribed.
 */
export function defaultWorkers(): number {
  const cores = navigator.hardwareConcurrency;
  if (typeof cores !== "number" || !Number.isFinite(cores)) {
    return 1;
  }
  return Math.min(MOST_WORKERS, Math.max(1, Math.floor(cores) - 1));
}

/** Whatever was stored, as far as it can be trusted. */
function stored(): { workers?: unknown; theme?: unknown; arithmetic?: unknown } {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw === null) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    // Unparseable, or a browser refusing storage altogether. Either way the defaults are
    // better than a page that will not load.
    return {};
  }
}

export const useSettingsStore = defineStore("settings", () => {
  const saved = stored();

  const workers = ref(
    typeof saved.workers === "number" && Number.isFinite(saved.workers)
      ? Math.min(MOST_WORKERS, Math.max(1, Math.floor(saved.workers)))
      : defaultWorkers(),
  );

  const theme = ref<Theme>(
    THEMES.includes(saved.theme as Theme) ? (saved.theme as Theme) : "system",
  );

  // Floating point by default: it is what every other FROG implementation uses, so a report
  // produced here is comparable with one produced anywhere else without further thought.
  const arithmetic = ref<ArithmeticChoice>(
    ARITHMETICS.includes(saved.arithmetic as ArithmeticChoice)
      ? (saved.arithmetic as ArithmeticChoice)
      : "float",
  );

  watch(
    [workers, theme, arithmetic],
    ([nextWorkers, nextTheme, nextArithmetic]) => {
      applyTheme(nextTheme);
      try {
        localStorage.setItem(
          SETTINGS_KEY,
          JSON.stringify({
            workers: nextWorkers,
            theme: nextTheme,
            arithmetic: nextArithmetic,
          }),
        );
      } catch {
        // A browser with storage switched off still gets a working page, just a forgetful one.
      }
    },
    { immediate: true },
  );

  return { workers, theme, arithmetic };
});
