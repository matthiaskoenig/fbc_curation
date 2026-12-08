// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import ThemeToggle from "../../src/components/ThemeToggle.vue";
import { useSettingsStore } from "../../src/stores/settings";

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("ThemeToggle", () => {
  it("offers light, dark and following the system", () => {
    const page = mount(ThemeToggle);
    expect(page.findAll("[data-theme]").map((b) => b.attributes("data-theme"))).toEqual([
      "light",
      "dark",
      "system",
    ]);
  });

  it("draws each choice rather than naming it", () => {
    const page = mount(ThemeToggle);
    for (const button of page.findAll("[data-theme]")) {
      expect(button.find("svg").exists()).toBe(true);
      // The label is still there for a screen reader, just not drawn as the control.
      expect(button.attributes("aria-label")).toBeTruthy();
    }
  });

  it("marks the chosen one as pressed", async () => {
    const page = mount(ThemeToggle);
    await page.get('[data-theme="dark"]').trigger("click");
    expect(useSettingsStore().theme).toBe("dark");
    expect(page.get('[data-theme="dark"]').attributes("aria-pressed")).toBe("true");
    expect(page.get('[data-theme="light"]').attributes("aria-pressed")).toBe("false");
  });
});
