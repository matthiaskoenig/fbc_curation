// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import DataTable from "../../src/components/DataTable.vue";
import type { Row } from "../../src/engine/engine";
import type { Column } from "../../src/types/table";

const COLUMNS: Column[] = [
  { key: "reaction", label: "reaction", numeric: false },
  { key: "status", label: "status", numeric: false },
  { key: "value", label: "value", numeric: true },
];

const ROW_HEIGHT = 32;
const VIEWPORT = 480;

/** A table big enough that rendering all of it would be the bug this component avoids. */
function many(count: number): Row[] {
  return Array.from({ length: count }, (_, at) => ({
    reaction: `R_${String(at).padStart(5, "0")}`,
    status: "optimal",
    value: at,
  }));
}

/**
 * Mounts the table with a viewport the component can measure.
 *
 * jsdom reports every element as zero-sized, so the height is passed in rather than read
 * from the DOM. The component takes it as a prop for exactly this reason.
 */
function show(rows: Row[], columns: Column[] = COLUMNS) {
  return mount(DataTable, {
    props: { rows, columns, rowHeight: ROW_HEIGHT, viewportHeight: VIEWPORT },
    attachTo: document.body,
  });
}

/** The real rows. The two spacers that make the scrollbar the right length are not rows. */
const bodyRows = (page: ReturnType<typeof show>) => page.findAll("tbody tr:not([data-spacer])");

/** Pretends the visitor scrolled to this offset. */
async function scrollTo(page: ReturnType<typeof show>, top: number) {
  const viewport = page.get("[data-viewport]").element as HTMLElement;
  Object.defineProperty(viewport, "scrollTop", {
    value: top,
    configurable: true,
    writable: true,
  });
  await page.get("[data-viewport]").trigger("scroll");
}

describe("DataTable", () => {
  it("renders a bounded number of rows for a large table", () => {
    const page = show(many(20000));
    expect(bodyRows(page).length).toBeGreaterThan(0);
    expect(bodyRows(page).length).toBeLessThanOrEqual(60);
  });

  it("renders later rows after a scroll", async () => {
    const page = show(many(20000));
    expect(page.text()).toContain("R_00000");
    await scrollTo(page, 10000 * ROW_HEIGHT);
    expect(page.text()).toContain("R_10000");
    expect(page.text()).not.toContain("R_00000");
  });

  it("filters case-insensitively on any cell", async () => {
    const rows: Row[] = [
      { reaction: "ACALD", status: "optimal", value: 1 },
      { reaction: "PFK", status: "infeasible", value: 2 },
    ];
    const page = show(rows);
    await page.get("[data-filter]").setValue("acald");
    expect(bodyRows(page)).toHaveLength(1);
    expect(page.text()).toContain("ACALD");
    expect(page.text()).not.toContain("PFK");
  });

  it("shows the filtered count and the total", async () => {
    const page = show(many(20000));
    await page.get("[data-filter]").setValue("R_00001");
    // R_00001, and R_00001x does not exist, so exactly one matches.
    expect(page.text()).toMatch(/1 of 20000/);
  });

  it("sorts ascending then descending on a header click", async () => {
    const rows: Row[] = [
      { reaction: "B", status: "optimal", value: 2 },
      { reaction: "A", status: "optimal", value: 1 },
      { reaction: "C", status: "optimal", value: 3 },
    ];
    const page = show(rows);
    const first = () => bodyRows(page)[0]!.text();

    await page.get('[data-sort="reaction"]').trigger("click");
    expect(first()).toContain("A");
    await page.get('[data-sort="reaction"]').trigger("click");
    expect(first()).toContain("C");
  });

  it("sorts numbers as numbers", async () => {
    const rows: Row[] = [
      { reaction: "a", status: "optimal", value: 9 },
      { reaction: "b", status: "optimal", value: 10 },
    ];
    const page = show(rows);
    await page.get('[data-sort="value"]').trigger("click");
    expect(bodyRows(page)[0]!.text()).toContain("9");
  });

  it("sorts nulls last in both directions", async () => {
    const rows: Row[] = [
      { reaction: "a", status: "infeasible", value: null },
      { reaction: "b", status: "optimal", value: 2 },
      { reaction: "c", status: "optimal", value: 1 },
    ];
    const page = show(rows);
    const lastReaction = () => bodyRows(page).at(-1)!.text();

    await page.get('[data-sort="value"]').trigger("click");
    expect(lastReaction()).toContain("a");
    await page.get('[data-sort="value"]').trigger("click");
    expect(lastReaction()).toContain("a");
  });

  it("returns to the top of the list when the sort changes", async () => {
    const page = show(many(20000));
    await scrollTo(page, 10000 * ROW_HEIGHT);
    expect(page.text()).not.toContain("R_00000");

    await page.get('[data-sort="reaction"]').trigger("click");

    // Both the component's idea of where it is and the element's own scroll position have
    // to go back, or the visitor is left looking at the spacer below the rows.
    const viewport = page.get("[data-viewport]").element as HTMLElement;
    expect(viewport.scrollTop).toBe(0);
    expect(page.text()).toContain("R_00000");
  });

  it("returns to the top of the list when the filter changes", async () => {
    const page = show(many(20000));
    await scrollTo(page, 10000 * ROW_HEIGHT);
    await page.get("[data-filter]").setValue("R_00007");
    const viewport = page.get("[data-viewport]").element as HTMLElement;
    expect(viewport.scrollTop).toBe(0);
    expect(bodyRows(page)).toHaveLength(1);
  });

  it("says one row rather than 1 rows", () => {
    const page = show([{ reaction: "a", status: "optimal", value: 1 }]);
    expect(page.get("[data-count]").text()).toBe("1 row");
  });

  it("renders a null cell as empty", () => {
    const page = show([{ reaction: "a", status: "infeasible", value: null }]);
    const cells = bodyRows(page)[0]!.findAll("td");
    expect(cells.at(-1)!.text()).toBe("");
  });

  it("renders the solver's status as its own word", () => {
    const page = show([{ reaction: "a", status: "infeasible", value: null }]);
    expect(page.text()).toContain("infeasible");
  });

  it("keeps the filter when the sort changes", async () => {
    const rows: Row[] = [
      { reaction: "ACALD", status: "optimal", value: 2 },
      { reaction: "ACALDt", status: "optimal", value: 1 },
      { reaction: "PFK", status: "optimal", value: 3 },
    ];
    const page = show(rows);
    await page.get("[data-filter]").setValue("acald");
    expect(bodyRows(page)).toHaveLength(2);
    await page.get('[data-sort="value"]').trigger("click");
    expect(bodyRows(page)).toHaveLength(2);
    expect(bodyRows(page)[0]!.text()).toContain("ACALDt");
  });

  it("says so when a filter matches nothing", async () => {
    const page = show(many(100));
    await page.get("[data-filter]").setValue("no such reaction");
    expect(bodyRows(page)).toHaveLength(0);
    expect(page.text()).toMatch(/0 of 100/);
  });
});

describe("downloading a table", () => {
  it("offers a download when it was given a name to save under", () => {
    const page = mount(DataTable, {
      props: { rows: many(5), columns: COLUMNS, filename: "e_coli_core_fva.tsv" },
      attachTo: document.body,
    });
    expect(page.get("[data-download]").attributes("data-download")).toBe("e_coli_core_fva.tsv");
  });

  it("offers none when there is no name, rather than one that saves as untitled", () => {
    const page = mount(DataTable, {
      props: { rows: many(5), columns: COLUMNS },
      attachTo: document.body,
    });
    expect(page.find("[data-download]").exists()).toBe(false);
  });

  it("saves every row, not the ones the filter happens to show", async () => {
    // What a person saves is the table the engine produced; the filter is a way of
    // looking at it, not a way of cutting it down.
    const saved: string[] = [];
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      void (blob as Blob).text().then((text) => saved.push(text));
      return "blob:stub";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const page = mount(DataTable, {
      props: { rows: many(5), columns: COLUMNS, filename: "t.tsv" },
      attachTo: document.body,
    });
    await page.get("[data-filter]").setValue("R_00001");
    expect(page.get("[data-count]").text()).toBe("1 of 5");

    await page.get("[data-download]").trigger("click");
    await Promise.resolve();
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(saved[0]!.trim().split("\n")).toHaveLength(6);
  });
});
