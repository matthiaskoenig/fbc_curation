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
    // The lethal row is a stub rather than a width of zero; its own test says why.
    expect(widthOf(bars[2]!.attributes("style"))).toBeLessThan(3);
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

  it("leaves a lethal deletion a visible stub, so its colour is what says so", () => {
    // Nothing at all would read as a row the page had not drawn yet.
    expect(
      widthOf(show(ROWS, COLUMNS, 0.87).findAll("[data-bar]")[2]!.attributes("style")),
    ).toBeGreaterThan(0);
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
  /** A flux table of the shape a real one has: exchange bounds beside ordinary fluxes. */
  const ROWS: Row[] = [
    { reaction: "exchange", status: "optimal", minimum: -1000, maximum: 1000 },
    { reaction: "big", status: "optimal", minimum: 8, maximum: 10 },
    { reaction: "small", status: "optimal", minimum: 0.08, maximum: 0.1 },
    { reaction: "none", status: "infeasible", minimum: null, maximum: null },
  ];
  const bars = (page: ReturnType<typeof show>) => page.findAll("[data-bar]");
  const leftOf = (style: string | undefined) => Number(/left:\s*([\d.]+)%/u.exec(style ?? "")?.[1]);

  it("puts every range on one scale, so two reactions can be compared", () => {
    const drawn = bars(show(ROWS, COLUMNS));
    // The widest range in the table fills the scale; nothing is drawn outside it.
    expect(leftOf(drawn[0]!.attributes("style"))).toBeCloseTo(0, 0);
    expect(
      leftOf(drawn[0]!.attributes("style")) + widthOf(drawn[0]!.attributes("style")),
    ).toBeCloseTo(100, 0);
  });

  it("keeps a reaction four orders of magnitude smaller visible and apart from zero", () => {
    // This is what a linear scale cannot do: beside a bound of 1000, a flux of 0.1 is a
    // tenth of a pixel, and every ordinary reaction in the table collapses onto zero.
    const drawn = bars(show(ROWS, COLUMNS));
    const zero = Number(
      /left:\s*([\d.]+)%/u.exec(
        show(ROWS, COLUMNS).get("[data-zero]").attributes("style") ?? "",
      )?.[1],
    );
    const small = leftOf(drawn[2]!.attributes("style"));
    expect(small - zero).toBeGreaterThan(2);
  });

  it("is not stretched by a residual the FROG format itself calls zero", () => {
    // A tightened solver answers 0 as 1.3e-8. Taken as the smallest value in the table
    // that drags the scale over thirteen decades and squeezes every real flux into a band
    // at one end, so a value under the format's absolute tolerance does not set the floor.
    const withResidual: Row[] = [
      ...ROWS.slice(0, 3),
      { reaction: "residual", status: "optimal", minimum: 0, maximum: 1.3e-8 },
    ];
    const clean = bars(show(ROWS, COLUMNS));
    const noisy = bars(show(withResidual, COLUMNS));
    expect(leftOf(noisy[1]!.attributes("style"))).toBeCloseTo(
      leftOf(clean[1]!.attributes("style")),
      1,
    );
  });

  it("draws a residual at zero, because that is what it means", () => {
    const withResidual: Row[] = [
      ...ROWS.slice(0, 3),
      { reaction: "residual", status: "optimal", minimum: 0, maximum: 1.3e-8 },
    ];
    const page = show(withResidual, COLUMNS);
    const zero = Number(
      /left:\s*([\d.]+)%/u.exec(page.get("[data-zero]").attributes("style") ?? "")?.[1],
    );
    expect(leftOf(bars(page)[3]!.attributes("style"))).toBeCloseTo(zero, 1);
  });

  it("keeps the order of the values it draws", () => {
    const drawn = bars(show(ROWS, COLUMNS));
    expect(leftOf(drawn[1]!.attributes("style"))).toBeGreaterThan(
      leftOf(drawn[2]!.attributes("style")),
    );
  });

  it("gives a reaction with no variability a visible mark rather than nothing", () => {
    const page = show([{ reaction: "a", status: "optimal", minimum: 2, maximum: 2 }], COLUMNS);
    expect(widthOf(page.get("[data-bar]").attributes("style"))).toBeGreaterThan(0);
  });

  it("draws no range for a row the solver could not answer", () => {
    expect(bars(show(ROWS, COLUMNS))).toHaveLength(3);
  });

  it("shows where zero falls on the scale", () => {
    expect(show(ROWS, COLUMNS).find("[data-zero]").exists()).toBe(true);
  });

  it("puts the values the range was drawn from in the cell's title", () => {
    const title = show(ROWS, COLUMNS).findAll("[data-bar-cell]")[1]!.attributes("title");
    expect(title).toContain("8");
    expect(title).toContain("10");
  });
});

describe("a number in a cell", () => {
  const COLUMNS: Column[] = [{ key: "value", label: "value", numeric: true }];

  it("is shown at a precision a person can read", () => {
    const page = show([{ id: "a", status: "optimal", value: 0.8739215069684306 }], COLUMNS);
    expect(page.text()).toContain("0.873922");
    expect(page.text()).not.toContain("0.8739215069684306");
  });

  it("keeps the exact value one hover away, so nothing the module returned is lost", () => {
    const page = show([{ id: "a", status: "optimal", value: 0.8739215069684306 }], COLUMNS);
    expect(page.get("[data-cell]").attributes("title")).toBe("0.8739215069684306");
  });

  it("leaves a round number round", () => {
    const page = show([{ id: "a", status: "optimal", value: 0 }], COLUMNS);
    expect(page.text()).toContain("0");
    expect(page.text()).not.toContain("0.000000");
  });

  it("does not turn a very small flux into zero", () => {
    const page = show([{ id: "a", status: "optimal", value: 1.25e-9 }], COLUMNS);
    expect(page.text()).toContain("1.25e-9");
  });

  it("leaves text alone", () => {
    const page = show(
      [{ id: "a", status: "optimal", value: null }],
      [{ key: "status", label: "status", numeric: false }],
    );
    expect(page.text()).toContain("optimal");
  });
});
