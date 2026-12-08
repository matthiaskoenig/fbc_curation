// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SETTINGS_KEY, useSettingsStore } from "../../src/stores/settings";

/** Pretends the machine has this many logical cores. */
function cores(count: number): void {
  vi.stubGlobal("navigator", { ...globalThis.navigator, hardwareConcurrency: count });
}

/** A store built after whatever localStorage and navigator were set to. */
function fresh() {
  setActivePinia(createPinia());
  return useSettingsStore();
}

beforeEach(() => {
  localStorage.clear();
  cores(8);
});
afterEach(() => vi.unstubAllGlobals());

describe("the settings", () => {
  it("defaults the worker count below the core count", () => expect(fresh().workers).toBe(7));

  it("never defaults below one", () => {
    cores(1);
    expect(fresh().workers).toBe(1);
  });

  it("caps the default at eight", () => {
    cores(64);
    expect(fresh().workers).toBe(8);
  });

  it("defaults to one when the browser will not say how many cores it has", () => {
    vi.stubGlobal("navigator", { ...globalThis.navigator, hardwareConcurrency: undefined });
    expect(fresh().workers).toBe(1);
  });

  it("persists a changed worker count", async () => {
    const store = fresh();
    store.workers = 3;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(localStorage.getItem(SETTINGS_KEY)).toContain("3");
    expect(fresh().workers).toBe(3);
  });

  it("clamps a stored worker count that is out of range", () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ workers: 0 }));
    expect(fresh().workers).toBe(1);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ workers: 999 }));
    expect(fresh().workers).toBe(8);
  });

  it("ignores stored settings that are not json", () => {
    localStorage.setItem(SETTINGS_KEY, "{not json");
    expect(() => fresh()).not.toThrow();
    expect(fresh().workers).toBe(7);
  });

  it("ignores a stored theme it does not recognise", () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ theme: "neon" }));
    expect(fresh().theme).toBe("system");
  });

  it("persists the theme", async () => {
    const store = fresh();
    store.theme = "dark";
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fresh().theme).toBe("dark");
  });
});
