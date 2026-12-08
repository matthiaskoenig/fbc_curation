// One worker, one engine, one table at a time.
//
// GitHub Pages sends no COOP or COEP headers, so there is no SharedArrayBuffer and the module
// cannot be threaded. Parallelism is therefore several workers, each with its own instance of
// the module and its own copy of the model. The engine is made on the first message and kept,
// because instantiating the module is the expensive part.

import { type Arithmetic, type Engine, type TableName, createEngine } from "./engine";

export type ToWorker = {
  id: string;
  table: TableName;
  modelText: string;
  mode: Arithmetic;
};
export type FromWorker = { id: string; rows: unknown[] } | { id: string; error: string };

let engine: Promise<Engine> | undefined;

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const { id, table, modelText, mode } = event.data;
  try {
    engine ??= createEngine();
    const rows = await (await engine).run(table, modelText, mode);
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
