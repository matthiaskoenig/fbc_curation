// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import FrogIcon from "../../src/components/FrogIcon.vue";

describe("the FROG logo", () => {
  it("is drawn in the colour of the text it sits beside, so it survives both themes", () => {
    const svg = mount(FrogIcon).get("svg");
    expect(svg.html()).toContain("currentColor");
    expect(svg.html()).not.toContain("#000000");
  });

  it("is not read out, because the word FROG beside it already is", () => {
    expect(mount(FrogIcon).get("svg").attributes("aria-hidden")).toBe("true");
  });

  it("scales with the box it is given rather than carrying a size of its own", () => {
    const svg = mount(FrogIcon).get("svg");
    expect(svg.attributes("viewBox")).toBeTruthy();
    expect(svg.attributes("width")).toBeUndefined();
    expect(svg.attributes("height")).toBeUndefined();
  });
});
