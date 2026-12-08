// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import HomePage from "../../src/pages/HomePage.vue";
import { router } from "../../src/router";
import { useSettingsStore } from "../../src/stores/settings";

const show = () => mount(HomePage, { global: { plugins: [router] } });

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("the home page", () => {
  it("puts providing a model and running the analysis in two numbered steps", () => {
    const steps = show().findAll("[data-step]");
    expect(steps.map((step) => step.attributes("data-step"))).toEqual(["model", "run"]);
    expect(steps[0]!.text()).toMatch(/1/u);
    expect(steps[1]!.text()).toMatch(/2/u);
  });

  it("asks for a model before it offers to run anything", () => {
    const page = show();
    // The run button exists from the start so the step is not a surprise, and says why it
    // cannot be pressed yet rather than vanishing.
    expect(page.get("[data-compute]").attributes("disabled")).toBeDefined();
    expect(page.get('[data-step="run"]').text()).toMatch(/[Oo]pen a model/u);
  });

  it("offers the arithmetic the analysis runs in", () => {
    const page = show();
    expect(
      page.findAll("[data-arithmetic]").map((choice) => choice.attributes("data-arithmetic")),
    ).toEqual(["float", "exact", "both"]);
  });

  it("keeps the arithmetic a visitor chose", async () => {
    const page = show();
    await page.get('[data-arithmetic="exact"]').setValue();
    expect(useSettingsStore().arithmetic).toBe("exact");
  });

  it("says that a cobrapy report is produced from the command line, and links how", () => {
    const page = show();
    const note = page.get("[data-cobrapy]");
    expect(note.text()).toMatch(/cobrapy/u);
    expect(note.text()).toMatch(/command line|runfrog/u);
    // The command line page, not the documentation's front door: this note exists to send
    // someone to the one thing they cannot do here, so it lands them where installation is.
    expect(note.get("a").attributes("href")).toBe("./docs/cli/");
  });

  it("says where to read about the analysis", () => {
    expect(show().get("[data-docs]").attributes("href")).toBe("./docs/");
  });
});
