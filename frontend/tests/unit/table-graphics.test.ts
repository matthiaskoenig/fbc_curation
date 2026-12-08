// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import DataTable from "../../src/components/DataTable.vue";
import type { Row } from "../../src/engine/engine";
import type { Column } from "../../src/types/table";

/** The width a bar was drawn at, as a number of percent. */
const widthOf = (style: string | undefined) => Number(/width:\s*([\d.]+)%/u.exec(style ?? "")?.[1]);

const show = (rows: Row[], columns: Column[], reference?: number) =>
  mount(DataTable, {
    props: { rows, columns, rowHeight: 32, viewportHeight: 480, reference },
    attachTo: document.body,
  });

describe("a fraction column", () => {
  const COLUMNS: Column[] = [
    { key: "id", label: "reaction", numeric: false },
    { key: "value", label: "value", numeric: true },
    {
      key: "value",
      id: "relative",
      label: "relative to optimum",
      numeric: true,
      render: "fraction",
    },
  ];
  const ROWS: Row[] = [
    { id: "a", status: "optimal", value: 0.87 },
    { id: "b", status: "optimal", value: 0.435 },
    { id: "c", status: "optimal", value: 0 },
    { id: "d", status: "infeasible", value: null },
  ];

  it("draws each value against the optimum it was given", () => {
    const page = show(ROWS, COLUMNS, 0.87);
    const bars = page.findAll("[data-bar]");
    expect(widthOf(bars[0]!.attributes("style"))).toBeCloseTo(100, 0);
    expect(widthOf(bars[1]!.attributes("style"))).toBeCloseTo(50, 0);
    expect(widthOf(bars[2]!.attributes("style"))).toBeCloseTo(0, 0);
  });

  it("falls back to the largest value in the column when it is given no optimum", () => {
    const page = show(ROWS, COLUMNS);
    expect(widthOf(page.findAll("[data-bar]")[1]!.attributes("style"))).toBeCloseTo(50, 0);
  });

  it("colours a deletion that costs nothing differently from one that is lethal", () => {
    const page = show(ROWS, COLUMNS, 0.87);
    const bars = page.findAll("[data-bar]");
    expect(bars[0]!.attributes("data-bar")).toBe("keeps");
    expect(bars[2]!.attributes("data-bar")).toBe("lethal");
  });

  it("marks a value that is neither whole nor nothing as reduced", () => {
    const page = show(ROWS, COLUMNS, 0.87);
    expect(page.findAll("[data-bar]")[1]!.attributes("data-bar")).toBe("reduced");
  });

  it("draws no bar for a row the solver could not answer", () => {
    const page = show(ROWS, COLUMNS, 0.87);
    // Four rows, three bars: the infeasible one has nothing to draw.
    expect(page.findAll("[data-bar]")).toHaveLength(3);
  });

  it("says what the bar means", () => {
    const page = show(ROWS, COLUMNS, 0.87);
    expect(page.findAll("[data-bar-cell]")[1]!.attributes("title")).toMatch(/50/);
  });
});

describe("a range column", () => {
  const COLUMNS: Column[] = [
    { key: "reaction", label: "reaction", numeric: false },
    { key: "minimum", label: "minimum", numeric: true },
    { key: "maximum", label: "maximum", numeric: true },
    { key: "minimum", id: "range", label: "range", numeric: true, render: "range", to: "maximum" },
  ];
  const ROWS: Row[] = [
    { reaction: "a", status: "optimal", minimum: -10, maximum: 10 },
    { reaction: "b", status: "optimal", minimum: 0, maximum: 5 },
    { reaction: "c", status: "infeasible", minimum: null, maximum: null },
  ];

  it("puts every range on one scale, so two reactions can be compared", () => {
    const page = show(ROWS, COLUMNS);
    const bars = page.findAll("[data-bar]");
    // The scale spans -10 to 10: the first range fills it, the second is a quarter of it
    // starting at the middle.
    expect(widthOf(bars[0]!.attributes("style"))).toBeCloseTo(100, 0);
    expect(widthOf(bars[1]!.attributes("style"))).toBeCloseTo(25, 0);
    expect(Number(/left:\s*([\d.]+)%/u.exec(bars[1]!.attributes("style") ?? "")?.[1])).toBeCloseTo(
      50,
      0,
    );
  });

  it("gives a reaction with no variability a visible mark rather than nothing", () => {
    const page = show([{ reaction: "a", status: "optimal", minimum: 2, maximum: 2 }], COLUMNS);
    expect(widthOf(page.get("[data-bar]").attributes("style"))).toBeGreaterThan(0);
  });

  it("draws no range for a row the solver could not answer", () => {
    expect(show(ROWS, COLUMNS).findAll("[data-bar]")).toHaveLength(2);
  });

  it("shows where zero falls on the scale", () => {
    expect(show(ROWS, COLUMNS).find("[data-zero]").exists()).toBe(true);
  });
});
