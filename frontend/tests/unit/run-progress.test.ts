// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import RunProgress from "../../src/components/RunProgress.vue";
import { planFor } from "../../src/engine/plan";
import { useRunStore } from "../../src/stores/run";

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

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
      store.tables["fva"] = {
        table: "fva",
        mode: "float",
        state: "done",
        rows: 95,
        seconds: 2.5,
      };
    });
    expect(page.get('[data-table="fva"] [data-state="done"]').find("svg").exists()).toBe(true);
    // A table that has not finished must not carry one: a check is a claim.
    expect(page.find('[data-table="geneDeletion"] [data-state="done"]').exists()).toBe(false);
  });

  it("distinguishes waiting from running from done", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables["objective"] = {
        table: "objective",
        mode: "float",
        state: "done",
        rows: 1,
        seconds: 0.2,
      };
      store.tables["fva"] = {
        table: "fva",
        mode: "float",
        state: "running",
        rows: 0,
        seconds: 0,
      };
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
      store.tables["fva"] = {
        table: "fva",
        mode: "float",
        state: "done",
        rows: 95,
        seconds: 2.5,
      };
    });
    expect(page.get('[data-table="fva"]').text()).toContain("95");
  });

  it("says one row rather than 1 rows", () => {
    const page = show((store) => {
      store.state = "done";
      store.tables["objective"] = {
        table: "objective",
        mode: "float",
        state: "done",
        rows: 1,
        seconds: 0.2,
      };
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
          task.id,
          { table: task.table, mode: task.mode, state: "waiting" as const, rows: 0, seconds: 0 },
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
  it("counts the tables that have finished out of the tables planned", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables["objective"]!.state = "done";
      store.tables["fva"]!.state = "running";
    });
    const bar = page.get("[data-progress]");
    expect(bar.attributes("aria-valuenow")).toBe("1");
    expect(bar.attributes("aria-valuemax")).toBe("4");
    expect(page.get("[data-progress-fill]").attributes("style")).toContain("width: 25%");
  });

  it("counts both arithmetics when both were asked for", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables = Object.fromEntries(
        planFor("both").map((task) => [
          task.id,
          { table: task.table, mode: task.mode, state: "waiting" as const, rows: 0, seconds: 0 },
        ]),
      );
      store.tables["objective"]!.state = "done";
      store.tables["objective:exact"]!.state = "done";
    });
    expect(page.get("[data-progress]").attributes("aria-valuemax")).toBe("8");
    expect(page.get("[data-progress-fill]").attributes("style")).toContain("width: 25%");
  });

  it("says in words how far along it is", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables["objective"]!.state = "done";
    });
    expect(page.get("[data-progress]").text()).toContain("1 of 4 tables");
  });

  it("is full when the run is done", () => {
    const page = show((store) => {
      store.state = "done";
      for (const table of Object.values(store.tables)) {
        table.state = "done";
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

  it("marks a table being computed as running without claiming how far it is", () => {
    // The module answers a table whole: it reports no progress inside one, so a bar that
    // filled while a table ran would be a number the page made up.
    const page = show((store) => {
      store.state = "running";
      store.tables["fva"]!.state = "running";
    });
    expect(page.find('[data-table="fva"] [data-working]').exists()).toBe(true);
    expect(page.find('[data-table="objective"] [data-working]').exists()).toBe(false);
  });
});

describe("the frog on the bar", () => {
  it("rides at the head of what is done", () => {
    const page = show((store) => {
      store.state = "running";
      store.tables["objective"]!.state = "done";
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
