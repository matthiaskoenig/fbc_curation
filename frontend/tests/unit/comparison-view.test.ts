// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import ComparisonView from "../../src/components/ComparisonView.vue";
import { COLUMNS } from "../../src/engine/engine";
import type { RunComparison } from "../../src/pages/tabs";

const table = (over: Partial<RunComparison["tables"][number]> = {}) => ({
  table: "fva" as const,
  label: "Flux variability",
  columns: COLUMNS.fva,
  ready: true,
  compared: 95,
  differences: [],
  agree: true,
  ...over,
});

const show = (over: Partial<RunComparison> = {}) =>
  mount(ComparisonView, {
    props: {
      comparison: {
        left: "Optimization",
        right: "Exact",
        brought: false,
        tables: [table()],
        agree: true,
        ...over,
      },
    },
    attachTo: document.body,
  });

describe("ComparisonView", () => {
  it("says which two arithmetics are being held against each other", () => {
    expect(show().text()).toMatch(/optimization/iu);
    expect(show().text()).toMatch(/exact/iu);
  });

  it("says the two agree when nothing was found", () => {
    expect(show().get("[data-verdict]").text()).toMatch(/agree|same/iu);
  });

  it("says they do not when something was", () => {
    const page = show({
      agree: false,
      tables: [
        table({
          agree: false,
          differences: [
            { key: "R1", column: "maximum", left: 1, right: 1.5, absolute: 0.5, relative: 1 / 3 },
          ],
        }),
      ],
    });
    expect(page.get("[data-verdict]").text()).toMatch(/differ|not/iu);
  });

  it("says it is still working rather than claiming the two agree", () => {
    const page = show({ agree: null, tables: [table({ ready: false, agree: true })] });
    expect(page.get("[data-verdict]").text()).toMatch(/still|waiting|comput/iu);
  });

  it("reports how many rows each table was compared over", () => {
    expect(show().get('[data-table="fva"]').text()).toContain("95 rows");
  });

  it("says one row rather than 1 rows", () => {
    const page = show({ tables: [table({ compared: 1 })] });
    expect(page.get('[data-table="fva"]').text()).toContain("1 row ");
    expect(page.get('[data-table="fva"]').text()).not.toContain("1 rows");
  });

  it("says one difference rather than 1 differs", () => {
    const page = show({
      agree: false,
      tables: [
        table({
          agree: false,
          compared: 2,
          differences: [
            { key: "R1", column: "maximum", left: 1, right: 2, absolute: 1, relative: 0.5 },
          ],
        }),
      ],
    });
    expect(page.get('[data-table="fva"]').text()).toContain("1 differs");
  });

  it("lists each difference with both values and how far apart they are", () => {
    const page = show({
      agree: false,
      tables: [
        table({
          agree: false,
          differences: [
            { key: "R_PFK", column: "maximum", left: 1, right: 1.5, absolute: 0.5, relative: 0.25 },
          ],
        }),
      ],
    });
    const row = page.get("[data-difference]");
    expect(row.text()).toContain("R_PFK");
    expect(row.text()).toContain("maximum");
    expect(row.text()).toContain("1.5");
  });

  it("names the tolerances it judged by, so the verdict can be checked", () => {
    expect(show().text()).toContain("1e-6");
    expect(show().text()).toContain("1e-4");
  });

  it("says it compared two tables it computed itself, when it did", () => {
    expect(show().get("[data-compare-note]").text()).toContain("this page computed");
  });

  it("does not claim it computed a report that came out of an archive", () => {
    const page = show({ right: "cobrapy", brought: true });
    expect(page.get("[data-compare-note]").text()).toContain("archive");
    expect(page.get("[data-compare-note]").text()).not.toContain("two tables this page computed");
  });

  it("says where the authoritative comparison will come from", () => {
    expect(show().get("[data-compare-note] a").attributes("href")).toMatch(/fbc-core\/issues\/6/u);
  });
});
