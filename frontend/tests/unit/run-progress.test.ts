// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import RunProgress from "../../src/components/RunProgress.vue";
import { planFor } from "../../src/engine/plan";
import { type TableProgress, useRunStore } from "../../src/stores/run";

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

/**
 * One table's progress, with the parts a test does not care about filled in.
 *
 * A finished table has answered every row it planned; a running one is given a plan a test
 * can set so the bar and the estimate have something to work from.
 */
function progress(
  over: Partial<TableProgress> & Pick<TableProgress, "table" | "state">,
): TableProgress {
  const rows = over.rows ?? (over.state === "done" ? (over.planned ?? 0) : 0);
  return {
    mode: "float",
    seconds: 0,
    piecesDone: over.state === "done" ? 1 : 0,
    pieces: 1,
    ...over,
    rows,
    planned: over.planned ?? rows,
  };
}

/** Mounts the component over a store put into the state the test is about. */
function show(arrange: (store: ReturnType<typeof useRunStore>) => void) {
  const store = useRunStore();
  arrange(store);
  return mount(RunProgress);
}

describe("RunProgress", () => {
  it("shows one line per table", () => {
    const page = show(() => {});
    const lines = page.findAll("[data-table]");
    expect(lines).toHaveLength(4);
    expect(page.text()).toContain("objective");
    expect(page.text()).toContain("flux variability");
    expect(page.text()).toContain("reaction deletion");
    expect(page.text()).toContain("gene deletion");
  });

  it("shows no percentage for a table that has not started", () => {
    const page = show((store) => {
      store.state = "running";
    });
    const waiting = page.get('[data-table="fva"]');
    expect(waiting.text()).not.toContain("%");
    expect(waiting.find("progress").exists()).toBe(false);
  });

  it("marks a finished table with a check", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables["fva"] = progress({
        table: "fva",
        mode: "float",
        state: "done",
        rows: 95,
        planned: 95,
        seconds: 2.5,
      });
    });
    expect(page.get('[data-table="fva"] [data-state="done"]').find("svg").exists()).toBe(true);
    // A table that has not finished must not carry one: a check is a claim.
    expect(page.find('[data-table="geneDeletion"] [data-state="done"]').exists()).toBe(false);
  });

  it("distinguishes waiting from running from done", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables["objective"] = progress({
        table: "objective",
        mode: "float",
        state: "done",
        rows: 1,
        planned: 1,
        seconds: 0.2,
      });
      store.tables["fva"] = progress({
        table: "fva",
        mode: "float",
        state: "running",
        rows: 0,
        planned: 95,
        seconds: 0,
      });
    });
    expect(page.get('[data-table="objective"] [data-state]').attributes("data-state")).toBe("done");
    expect(page.get('[data-table="fva"] [data-state]').attributes("data-state")).toBe("running");
    expect(page.get('[data-table="geneDeletion"] [data-state]').attributes("data-state")).toBe(
      "waiting",
    );
  });

  it("shows the row count of a finished table", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables["fva"] = progress({
        table: "fva",
        mode: "float",
        state: "done",
        rows: 95,
        planned: 95,
        seconds: 2.5,
      });
    });
    expect(page.get('[data-table="fva"]').text()).toContain("95");
  });

  it("says one row rather than 1 rows", () => {
    const page = show((store) => {
      store.state = "done";
      store.tables["objective"] = progress({
        table: "objective",
        mode: "float",
        state: "done",
        rows: 1,
        planned: 1,
        seconds: 0.2,
      });
    });
    expect(page.get('[data-table="objective"]').text()).toContain("1 row ");
    expect(page.get('[data-table="objective"]').text()).not.toContain("1 rows");
  });

  it("shows the elapsed time while running", () => {
    const page = show((store) => {
      store.state = "running";
      store.elapsedSeconds = 12;
    });
    expect(page.text()).toMatch(/12/);
  });

  it("shows the number of workers the run used, not the number chosen", () => {
    const page = show((store) => {
      store.state = "running";
      store.workersChosen = 8;
      store.workersUsed = 4;
    });
    expect(page.text()).toContain("4 workers");
    expect(page.text()).not.toContain("8 workers");
    // And it says why the choice did not take effect.
    expect(page.text()).toMatch(/one per table/i);
    expect(page.text()).not.toMatch(/ ,/);
  });

  it("says nothing extra when every chosen worker was used", () => {
    const page = show((store) => {
      store.state = "running";
      store.workersChosen = 3;
      store.workersUsed = 3;
    });
    expect(page.text()).toContain("3 workers");
    expect(page.text()).not.toMatch(/one per table/i);
  });

  it("offers cancel only while running", () => {
    const running = show((store) => {
      store.state = "running";
    });
    expect(running.find("[data-cancel]").exists()).toBe(true);

    const done = show((store) => {
      store.state = "done";
    });
    expect(done.find("[data-cancel]").exists()).toBe(false);
  });

  it("shows the reason when the run fails", () => {
    const page = show((store) => {
      store.state = "failed";
      store.reason = "the model carries no fbc package";
    });
    expect(page.text()).toContain("the model carries no fbc package");
    expect(page.findAll("[data-table]")).toHaveLength(0);
  });
});

describe("a run in both arithmetics", () => {
  it("lists each table twice and says which arithmetic each row is", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables = Object.fromEntries(
        planFor("both").map((task) => [
          task.resultId,
          progress({ table: task.table, mode: task.mode, state: "waiting" }),
        ]),
      );
    });
    expect(page.findAll("[data-table]")).toHaveLength(8);
    expect(page.get('[data-table="fva:exact"]').text()).toContain("exact");
    // The floating point rows are the ordinary case and are not labelled with it.
    expect(page.get('[data-table="fva"]').text()).not.toContain("exact");
  });
});

describe("the progress of a run", () => {
  /** A run over a model with 1 objective, 95 reactions and 4 genes: 195 rows in all. */
  function planned(store: ReturnType<typeof useRunStore>): void {
    store.state = "running";
    store.tables = {
      objective: progress({ table: "objective", state: "waiting", planned: 1 }),
      fva: progress({ table: "fva", state: "waiting", planned: 95 }),
      reactionDeletion: progress({ table: "reactionDeletion", state: "waiting", planned: 95 }),
      geneDeletion: progress({ table: "geneDeletion", state: "waiting", planned: 4 }),
    };
  }

  it("counts the rows answered out of the rows the model has", () => {
    // Rows, not tables: the engine is asked for each table in pieces, and the model's own
    // description says how many rows there will be before the first piece is answered.
    const page = show((store) => {
      planned(store);
      store.tables["objective"]!.state = "done";
      store.tables["objective"]!.rows = 1;
      store.tables["fva"]!.state = "running";
      store.tables["fva"]!.rows = 47;
    });
    const bar = page.get("[data-progress]");
    expect(bar.attributes("aria-valuenow")).toBe("48");
    expect(bar.attributes("aria-valuemax")).toBe("195");
    expect(page.get("[data-progress-fill]").attributes("style")).toContain("width: 24.6");
  });

  it("counts the rows of both arithmetics when both were asked for", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables = Object.fromEntries(
        planFor("both").map((task) => [
          task.resultId,
          progress({ table: task.table, mode: task.mode, state: "waiting", planned: 10 }),
        ]),
      );
      store.tables["objective"]!.state = "done";
      store.tables["objective"]!.rows = 10;
      store.tables["objective:exact"]!.state = "done";
      store.tables["objective:exact"]!.rows = 10;
    });
    expect(page.get("[data-progress]").attributes("aria-valuemax")).toBe("80");
    expect(page.get("[data-progress-fill]").attributes("style")).toContain("width: 25%");
  });

  it("says in words how many rows are done", () => {
    const page = show((store) => {
      planned(store);
      store.tables["objective"]!.state = "done";
      store.tables["objective"]!.rows = 1;
    });
    expect(page.get("[data-progress]").text()).toContain("1 of 195 rows");
  });

  it("is full when the run is done", () => {
    const page = show((store) => {
      store.state = "done";
      for (const table of Object.values(store.tables)) {
        table.state = "done";
        table.planned = 10;
        table.rows = 10;
      }
    });
    expect(page.get("[data-progress-fill]").attributes("style")).toContain("width: 100%");
  });

  it("shows no bar before a run has started", () => {
    const page = show((store) => {
      store.state = "idle";
    });
    expect(page.find("[data-progress]").exists()).toBe(false);
  });

  it("shows how far into a table it is, once that table has answered a piece", () => {
    const page = show((store) => {
      planned(store);
      store.tables["fva"]!.state = "running";
      store.tables["fva"]!.rows = 19;
    });
    const mark = page.get('[data-table="fva"] [data-working] span');
    expect(mark.attributes("style")).toContain("width: 20%");
    // Not an animation standing in for a number: the number is there.
    expect(mark.classes()).not.toContain("animate-working");
  });

  it("moves a mark without claiming a position until the first piece is in", () => {
    // A table whose first piece has not landed has nothing measured, so it says it is
    // working rather than claiming a fraction.
    const page = show((store) => {
      planned(store);
      store.tables["fva"]!.state = "running";
    });
    const mark = page.get('[data-table="fva"] [data-working] span');
    expect(mark.classes()).toContain("animate-working");
    expect(page.find('[data-table="objective"] [data-working]').exists()).toBe(false);
  });
});

describe("how much longer the run has", () => {
  it("says nothing about the time until something has been measured", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables["fva"]!.state = "running";
      store.tables["fva"]!.planned = 95;
    });
    // An estimate before the first piece landed would be a guess wearing the clothes of a
    // measurement, so the page says what it is doing instead.
    expect(page.get("[data-remaining]").text()).toContain("estimating");
  });

  it("waits until every table is measured before putting a number on it", () => {
    // Found by running iJR904 in a browser: summing only the tables measured so far said
    // "a moment" with fifteen seconds to go, because the tables that had not answered a
    // piece yet counted as nothing. An estimate of part of the run is not an estimate of
    // the run, and it is wrong the one way that matters.
    const page = show((store) => {
      store.state = "running";
      store.workersUsed = 1;
      store.tables = {
        fva: progress({ table: "fva", state: "running", rows: 90, planned: 95, seconds: 9 }),
        geneDeletion: progress({ table: "geneDeletion", state: "running", planned: 904 }),
      };
    });
    expect(page.get("[data-remaining]").text()).toContain("estimating");
  });

  it("estimates from the rate each table itself achieved", () => {
    const page = show((store) => {
      store.state = "running";
      store.workersUsed = 1;
      store.tables = {
        // 19 rows in 1.9 worker seconds: a tenth of a second a row, 76 rows to go.
        fva: progress({ table: "fva", state: "running", rows: 19, planned: 95, seconds: 1.9 }),
      };
    });
    expect(page.get("[data-remaining]").text()).toContain("about 8 s left");
  });

  it("divides the work left by the workers that are getting through it", () => {
    // The same work on four workers takes a quarter as long on the clock. A page that said
    // otherwise would be telling a visitor with eight cores to expect a one-core wait.
    const page = show((store) => {
      store.state = "running";
      store.workersUsed = 4;
      store.tables = {
        fva: progress({ table: "fva", state: "running", rows: 19, planned: 95, seconds: 1.9 }),
      };
    });
    expect(page.get("[data-remaining]").text()).toContain("a moment");
  });

  it("says how much longer a single table has, beside that table", () => {
    const page = show((store) => {
      store.state = "running";
      store.workersUsed = 1;
      store.tables = {
        fva: progress({
          table: "fva",
          state: "running",
          rows: 100,
          planned: 1100,
          seconds: 10,
        }),
      };
    });
    // 100 rows in 10 seconds, 1000 to go: a hundred seconds, which is told in minutes.
    expect(page.get('[data-table="fva"]').text()).toContain("about 1.5 min");
    expect(page.get('[data-table="fva"]').text()).toContain("100 of 1100");
  });

  it("says nothing about the time once the run is over", () => {
    const page = show((store) => {
      store.state = "done";
      for (const table of Object.values(store.tables)) {
        table.state = "done";
      }
    });
    expect(page.find("[data-remaining]").exists()).toBe(false);
  });
});

describe("the frog on the bar", () => {
  it("rides at the head of the rows that are done", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables = {
        objective: progress({ table: "objective", state: "done", rows: 1, planned: 1 }),
        fva: progress({ table: "fva", state: "waiting", planned: 3 }),
      };
    });
    expect(page.get("[data-frog]").attributes("style")).toContain("left: 25%");
  });

  it("jumps while the run is going", () => {
    const page = show((store) => {
      store.state = "running";
    });
    expect(page.get("[data-frog]").classes()).toContain("animate-hop");
  });

  it("sits still once the run is done, having nowhere left to go", () => {
    const page = show((store) => {
      store.state = "done";
      for (const table of Object.values(store.tables)) {
        table.state = "done";
        table.planned = 10;
        table.rows = 10;
      }
    });
    expect(page.get("[data-frog]").classes()).not.toContain("animate-hop");
    expect(page.get("[data-frog]").attributes("style")).toContain("left: 100%");
  });
});

describe("a run that was stopped", () => {
  it("shows no spinner and no moving mark once a table has stopped", () => {
    const page = show((store) => {
      store.state = "cancelled";
      for (const table of Object.values(store.tables)) {
        table.state = "stopped";
      }
    });
    expect(page.find("[data-working]").exists()).toBe(false);
    expect(page.find(".animate-spin").exists()).toBe(false);
  });

  it("says a stopped table stopped, not that it is waiting", () => {
    // "waiting" promises a table that is about to be computed. Nothing is coming.
    const page = show((store) => {
      store.state = "cancelled";
      store.tables["fva"]!.state = "stopped";
    });
    expect(page.get('[data-table="fva"]').text()).toContain("stopped");
    expect(page.get('[data-table="fva"]').text()).not.toContain("waiting");
  });

  it("hides the bar once the run has stopped, having nothing left to measure", () => {
    const page = show((store) => {
      store.state = "cancelled";
      for (const table of Object.values(store.tables)) {
        table.state = "stopped";
      }
    });
    expect(page.find("[data-progress]").exists()).toBe(false);
  });
});
