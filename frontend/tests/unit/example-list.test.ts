// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import ExampleList from "../../src/components/ExampleList.vue";
import { EXAMPLES } from "../../src/model/load";

describe("ExampleList", () => {
  it("names each example by its id, so a test clicks an example and not a label", () => {
    const page = mount(ExampleList);
    expect(page.findAll("[data-example]").map((item) => item.attributes("data-example"))).toEqual(
      EXAMPLES.map((example) => example.id),
    );
  });

  it("emits the id of the one that was clicked", async () => {
    const page = mount(ExampleList);
    await page.get(`[data-example="${EXAMPLES[1]!.id}"]`).trigger("click");
    expect(page.emitted("choose")).toEqual([[EXAMPLES[1]!.id]]);
  });
});
