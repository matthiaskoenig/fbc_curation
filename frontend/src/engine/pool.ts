import type { ModelShape, Row } from "./engine";
import type { RunTask } from "./plan";
import type { FromWorker, ToWorker } from "./worker";

/** What a run reports as it goes, so the page can show real progress rather than a spinner. */
export type PoolEvent =
  | { kind: "started"; task: string }
  | { kind: "finished"; task: string; rows: number; seconds: number }
  | { kind: "failed"; task: string; reason: string };

/** The pieces of one table, by the position each covers, waiting to be put back together. */
type Pieces = Map<number, Row[]>;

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

      // Keyed by the table each piece belongs to, because a table split across workers comes
      // back in whatever order the workers finish and has to be rejoined in document order.
      const pieces = new Map<string, Pieces>();
      let answered = 0;
      const queue = [...tasks];
      const count = effectiveWorkers(workers, tasks.length);

      /** The tables, each one piece again, in the order the engine would have given them. */
      function joined(): Map<string, Row[]> {
        const out = new Map<string, Row[]>();
        for (const [table, parts] of pieces) {
          const inOrder = [...parts.keys()].sort((a, b) => a - b);
          out.set(
            table,
            inOrder.flatMap((at) => parts.get(at) ?? []),
          );
        }
        return out;
      }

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
            if (answered === tasks.length) {
              finish(() => resolve(joined()));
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
            if (!("rows" in answer)) {
              // A description, which a run never asks a pool's worker for. Ignored rather
              // than treated as rows: the alternative is an empty table in the report.
              return;
            }
            const parts = pieces.get(task.resultId) ?? new Map<number, Row[]>();
            parts.set(task.shard, answer.rows as Row[]);
            pieces.set(task.resultId, parts);
            answered += 1;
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
            subset: task.subset,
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

/**
 * What the model holds, from a worker of its own.
 *
 * This is what a run asks before it plans: the rows each table will have, so the work can be
 * split across workers and the page can say how far along it is and how much longer it has.
 * It costs one read of the document and no linear programme.
 *
 * A worker of its own, torn down straight away, because the pool's workers do not exist yet
 * at this point - how many there are depends on how many pieces the plan has, which depends
 * on this answer.
 *
 * @param modelText the SBML document
 * @param spawn how to make the worker; the page leaves it alone and a test supplies its own
 */
export function describeModel(
  modelText: string,
  spawn: () => Worker = spawnWorker,
): Promise<ModelShape> {
  return new Promise<ModelShape>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = spawn();
    } catch (error) {
      reject(
        new Error(
          `A worker could not be started: ${error instanceof Error ? error.message : String(error)}.`,
        ),
      );
      return;
    }

    const done = (outcome: () => void): void => {
      worker.terminate();
      outcome();
    };

    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const answer = event.data;
      if ("error" in answer) {
        done(() => reject(new Error(answer.error)));
      } else if ("shape" in answer) {
        done(() => resolve(answer.shape));
      }
    };
    worker.onerror = (event: unknown) => {
      const detail =
        typeof event === "object" && event !== null && "message" in event
          ? String((event as { message: unknown }).message)
          : "no reason given";
      done(() => reject(new Error(`A worker stopped before it answered: ${detail}.`)));
    };

    const request: ToWorker = { kind: "describe", id: "describe", modelText };
    worker.postMessage(request);
  });
}
