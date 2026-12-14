import type { ArchiveContents, ArchiveToWrite, ModelShape, Row } from "./engine";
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
 * One question for one worker, which is torn down as soon as it answers.
 *
 * The pool's workers do not exist at the moments these are asked: how many there are
 * depends on the plan, which depends on the description, and an archive is read before
 * there is a run at all. Each of these costs one instantiation of the module, which is why
 * they are not on the main thread either - the thread that draws the page should not be
 * holding megabytes of WebAssembly.
 *
 * @param message what to ask
 * @param answerOf the part of the answer this question wants
 * @param spawn how to make the worker; the page leaves it alone and a test supplies its own
 */
async function askOnce<T>(
  message: ToWorker,
  answerOf: (answer: FromWorker) => T | undefined,
  spawn: () => Worker,
): Promise<T> {
  let worker: Worker;
  try {
    worker = spawn();
  } catch (error) {
    throw new Error(
      `A worker could not be started: ${error instanceof Error ? error.message : String(error)}.`,
      { cause: error },
    );
  }

  // Parsing and archive I/O have a one-minute deadline. Solver tasks can run much longer.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("The worker timed out after 60 seconds.")), 60_000);
      worker.onmessage = (event: MessageEvent<FromWorker>) => {
        try {
          const answer = event.data;
          if ("error" in answer) throw new Error(answer.error);
          const wanted = answerOf(answer);
          if (wanted === undefined) throw new Error("Unexpected worker response.");
          resolve(wanted);
        } catch (error) {
          reject(error);
        }
      };
      worker.onerror = (event) => {
        reject(
          new Error(`A worker stopped before it answered: ${event.message || "no reason given"}.`),
        );
      };
      worker.onmessageerror = () => reject(new Error("The worker response could not be read."));
      worker.postMessage(message);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}

/**
 * What the model holds.
 *
 * This is what a run asks before it plans: the rows each table will have, so the work can be
 * split across workers and the page can say how far along it is and how much longer it has.
 * It costs one read of the document and no linear programme.
 */
export function describeModel(
  modelText: string,
  spawn: () => Worker = spawnWorker,
): Promise<ModelShape> {
  return askOnce(
    { kind: "describe", id: "describe", modelText },
    (answer) => ("shape" in answer ? answer.shape : undefined),
    spawn,
  );
}

/**
 * A FROG report, or several, written into a COMBINE archive.
 *
 * Every decision about the archive is the engine's: where each file goes, what declares it,
 * which entry is the master, and the model's own name and digests. The page hands over rows
 * and gets bytes.
 */
export function writeArchive(
  spec: ArchiveToWrite,
  spawn: () => Worker = spawnWorker,
): Promise<Uint8Array> {
  return askOnce(
    { kind: "writeArchive", id: "writeArchive", spec },
    (answer) => ("archive" in answer ? answer.archive : undefined),
    spawn,
  );
}

/**
 * The model a COMBINE archive is about, and every FROG report in it.
 *
 * Reports are found by the manifest's format URIs, which is how the FROG specification says
 * one is found. The page never matches a filename or reads a manifest.
 */
export function readArchive(
  bytes: Uint8Array,
  spawn: () => Worker = spawnWorker,
): Promise<ArchiveContents> {
  return askOnce(
    { kind: "readArchive", id: "readArchive", bytes },
    (answer) => ("contents" in answer ? answer.contents : undefined),
    spawn,
  );
}
