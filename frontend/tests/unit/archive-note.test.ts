// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import RunPage from "../../src/pages/RunPage.vue";
import { router } from "../../src/router";
import { useRunStore } from "../../src/stores/run";

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

const finished = () => {
  const run = useRunStore();
  run.source = { filename: "e_coli_core.xml", text: "<sbml/>", origin: "example" };
  run.state = "done";
  return mount(RunPage, { global: { plugins: [router] } });
};

describe("what a finished run offers to take away", () => {
  it("says the tables can be saved and that the FROG archive cannot be yet", () => {
    const note = finished().get("[data-archive]");
    expect(note.text()).toMatch(/OMEX|archive/iu);
    // Not a promise and not a silence: the page says where the archive is coming from.
    expect(note.text()).toMatch(/fbc-core/u);
  });

  it("links the issue the archive waits on, so the claim can be checked", () => {
    expect(finished().get("[data-archive] a").attributes("href")).toMatch(
      /github\.com\/matthiaskoenig\/fbc-core\/issues\/\d+/u,
    );
  });

  it("says nothing about an archive before a run has finished", () => {
    const run = useRunStore();
    run.source = { filename: "e_coli_core.xml", text: "<sbml/>", origin: "example" };
    run.state = "running";
    expect(
      mount(RunPage, { global: { plugins: [router] } })
        .find("[data-archive]")
        .exists(),
    ).toBe(false);
  });
});
