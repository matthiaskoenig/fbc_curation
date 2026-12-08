// One worker, one engine, one table at a time.
//
// GitHub Pages sends no COOP or COEP headers, so there is no SharedArrayBuffer and the module
// cannot be threaded. Parallelism is therefore several workers, each with its own instance of
// the module and its own copy of the model. The engine is made on the first message and kept,
// because instantiating the module is the expensive part.

import {
  type Arithmetic,
  type ArchiveContents,
  type ArchiveToWrite,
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

/** Build a COMBINE archive. Here for the same reason: the module is megabytes. */
export type WriteArchiveMessage = { kind: "writeArchive"; id: string; spec: ArchiveToWrite };

/** Read a COMBINE archive: the model it is about and every FROG report in it. */
export type ReadArchiveMessage = { kind: "readArchive"; id: string; bytes: Uint8Array };

export type ToWorker = RunMessage | DescribeMessage | WriteArchiveMessage | ReadArchiveMessage;
export type FromWorker =
  | { id: string; rows: unknown[] }
  | { id: string; shape: ModelShape }
  | { id: string; archive: Uint8Array }
  | { id: string; contents: ArchiveContents }
  | { id: string; error: string };

let engine: Promise<Engine> | undefined;

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  const { id } = message;
  try {
    engine ??= createEngine();
    if (message.kind === "describe") {
      const shape = await (await engine).describe(message.modelText);
      const answer: FromWorker = { id, shape };
      self.postMessage(answer);
      return;
    }
    if (message.kind === "writeArchive") {
      const archive = await (await engine).writeArchive(message.spec);
      const answer: FromWorker = { id, archive };
      self.postMessage(answer);
      return;
    }
    if (message.kind === "readArchive") {
      const contents = await (await engine).readArchive(message.bytes);
      const answer: FromWorker = { id, contents };
      self.postMessage(answer);
      return;
    }
    const { table, modelText, mode, subset } = message;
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
