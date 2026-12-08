// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import TableTabs, { type Tab } from "../../src/components/TableTabs.vue";
import type { Column } from "../../src/types/table";

const COLUMNS: Column[] = [
  { key: "reaction", label: "reaction", numeric: false },
  { key: "value", label: "value", numeric: true },
];

const TABS: Tab[] = [
  {
    key: "fva",
    label: "Flux variability",
    rows: [{ reaction: "R1", status: "optimal", value: 1 }],
    columns: COLUMNS,
    filename: "e_coli_core_fva.tsv",
    reference: 0.87,
  },
];

describe("TableTabs", () => {
  // Both of these reach DataTable only through this component, and a test that mounts
  // DataTable on its own cannot tell whether they ever arrive.
  it("hands the table the name it would be saved under", () => {
    const page = mount(TableTabs, { props: { tabs: TABS }, attachTo: document.body });
    expect(page.get("[data-download]").attributes("data-download")).toBe("e_coli_core_fva.tsv");
  });

  it("hands the table the optimum its bars are drawn against", () => {
    const page = mount(TableTabs, { props: { tabs: TABS }, attachTo: document.body });
    expect(page.findComponent({ name: "DataTable" }).props("reference")).toBe(0.87);
  });
});
