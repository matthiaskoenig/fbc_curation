// One worker, one engine, one table at a time.
//
// GitHub Pages sends no COOP or COEP headers, so there is no SharedArrayBuffer and the module
// cannot be threaded. Parallelism is therefore several workers, each with its own instance of
// the module and its own copy of the model. The engine is made on the first message and kept,
// because instantiating the module is the expensive part.

import {
  type Arithmetic,
  type Engine,
  type ModelShape,
  type TableName,
  createEngine,
} from "./engine";

/** Solve a table, or a piece of one. */
export type RunMessage = {
  kind?: "run";
  id: string;
  table: TableName;
  modelText: string;
  mode: Arithmetic;
  /** The rows this piece covers. Absent asks for the whole table. */
  subset?: string[];
};

/**
 * Say what the model holds, without solving any of it.
 *
 * It happens here rather than on the main thread for the same reason the solving does: the
 * module is megabytes and instantiating it is the slow part, and the thread that draws the
 * page should be doing neither.
 */
export type DescribeMessage = { kind: "describe"; id: string; modelText: string };

export type ToWorker = RunMessage | DescribeMessage;
export type FromWorker =
  | { id: string; rows: unknown[] }
  | { id: string; shape: ModelShape }
  | { id: string; error: string };

let engine: Promise<Engine> | undefined;

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  const { id, modelText } = message;
  try {
    engine ??= createEngine();
    if (message.kind === "describe") {
      const shape = await (await engine).describe(modelText);
      const answer: FromWorker = { id, shape };
      self.postMessage(answer);
      return;
    }
    const { table, mode, subset } = message;
    const rows = await (await engine).run(table, modelText, mode, subset);
    const answer: FromWorker = { id, rows };
    self.postMessage(answer);
  } catch (error) {
    // The engine's message is the module's own, which is the only useful thing to say here.
    const answer: FromWorker = {
      id,
      error: error instanceof Error ? error.message : String(error),
    };
    self.postMessage(answer);
  }
};
