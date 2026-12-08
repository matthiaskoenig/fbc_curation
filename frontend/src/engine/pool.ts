import type { Row } from "./engine";
import type { RunTask } from "./plan";
import type { FromWorker, ToWorker } from "./worker";

/** What a run reports as it goes, so the page can show real progress rather than a spinner. */
export type PoolEvent =
  | { kind: "started"; task: string }
  | { kind: "finished"; task: string; rows: number; seconds: number }
  | { kind: "failed"; task: string; reason: string };

/** The run was stopped by the visitor. It carries no partial result: a half run is not one. */
export class CancelledError extends Error {
  constructor() {
    super("The run was cancelled.");
    this.name = "CancelledError";
  }
}

export type Pool = {
  run(
    modelText: string,
    tasks: RunTask[],
    onEvent: (event: PoolEvent) => void,
  ): Promise<Map<string, Row[]>>;
  cancel(): void;
};

/**
 * Runs a plan over a fixed number of workers.
 *
 * Each worker takes the next task as soon as it answers, so a long table does not hold up
 * the others. A failure fails the whole run: the module's refusals are about the model, not
 * about the moment, so a retry would fail the same way, and a FROG report missing one of its
 * four tables is not a report.
 *
 * `spawn` is injected so the pool can be tested without a `Worker` or the module.
 */
/**
 * How many workers a run will really use.
 *
 * More workers than tasks would leave some with nothing to do, so the request is clamped.
 * Exported because the page shows the number, and a page that showed the number asked for
 * rather than the number used would be inventing it.
 */
export function effectiveWorkers(requested: number, tasks: number): number {
  return Math.max(1, Math.min(requested, tasks));
}

export function createPool({ workers, spawn }: { workers: number; spawn: () => Worker }): Pool {
  let cancelled = false;
  let live: Worker[] = [];
  /** Set while a run is pending, so `cancel()` can end it rather than it noticing later. */
  let abortRun: (() => void) | null = null;

  function terminateAll(): void {
    for (const worker of live) {
      worker.terminate();
    }
    live = [];
  }

  return {
    cancel() {
      cancelled = true;
      terminateAll();
      abortRun?.();
    },

    run(modelText, tasks, onEvent) {
      if (cancelled) {
        return Promise.reject(new CancelledError());
      }

      const results = new Map<string, Row[]>();
      const queue = [...tasks];
      const count = effectiveWorkers(workers, tasks.length);

      return new Promise<Map<string, Row[]>>((resolve, reject) => {
        let settled = false;

        /** Ends the run once, tearing the workers down whichever way it ended. */
        function finish(outcome: () => void): void {
          if (settled) {
            return;
          }
          settled = true;
          abortRun = null;
          terminateAll();
          outcome();
        }

        abortRun = () => finish(() => reject(new CancelledError()));

        function give(worker: Worker): void {
          if (settled || cancelled) {
            return;
          }
          const task = queue.shift();
          if (task === undefined) {
            if (results.size === tasks.length) {
              finish(() => resolve(results));
            }
            return;
          }

          const startedAt = performance.now();
          onEvent({ kind: "started", task: task.id });

          worker.onmessage = (event: MessageEvent<FromWorker>) => {
            const answer = event.data;
            if (answer.id !== task.id) {
              return;
            }
            if ("error" in answer) {
              onEvent({ kind: "failed", task: task.id, reason: answer.error });
              finish(() => reject(new Error(answer.error)));
              return;
            }
            results.set(task.id, answer.rows as Row[]);
            onEvent({
              kind: "finished",
              task: task.id,
              rows: answer.rows.length,
              seconds: (performance.now() - startedAt) / 1000,
            });
            give(worker);
          };

          const request: ToWorker = {
            id: task.id,
            table: task.table,
            modelText,
            mode: task.mode,
          };
          worker.postMessage(request);
        }

        // A spawn that throws part way through must not leave the workers already made
        // running with nothing able to stop them: a browser refusing a worker is a real
        // possibility, and those workers would otherwise burn cores until the tab closed.
        try {
          spawnAll();
        } catch (error) {
          finish(() =>
            reject(
              new Error(
                `A worker could not be started: ${error instanceof Error ? error.message : String(error)}.`,
              ),
            ),
          );
        }

        function spawnAll(): void {
          for (let index = 0; index < count; index += 1) {
            const worker = spawn();
            live.push(worker);
            // A worker that dies takes the run with it. There is nothing to retry onto: the
            // usual reason is that the model did not fit in the worker's memory, and a
            // second worker would meet the same model.
            worker.onerror = (event: unknown) => {
              const detail =
                typeof event === "object" && event !== null && "message" in event
                  ? String((event as { message: unknown }).message)
                  : "no reason given";
              onEvent({ kind: "failed", task: "worker", reason: detail });
              finish(() => reject(new Error(`A worker stopped before it answered: ${detail}.`)));
            };
            give(worker);
          }
        }
      });
    },
  };
}

/**
 * Spawns the worker this pool talks to.
 *
 * A module worker, so it can import the engine facade. Vite sees the `new URL(..., import.meta.url)`
 * form and builds the worker and the module it loads as part of the page.
 */
export function spawnWorker(): Worker {
  return new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
}
