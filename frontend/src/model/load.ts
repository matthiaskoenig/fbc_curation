import index from "../../public/examples/index.json";
import type { ArchiveContents } from "../engine/engine";

/**
 * How an archive is read. The engine's reader, except in a test.
 *
 * Injected rather than imported outright because reading one means instantiating the
 * module in a worker, which a unit test has neither of; what is worth testing here is what
 * the page does with the answer and with a refusal, not the engine's reading of a zip.
 */
export type ArchiveReader = (bytes: Uint8Array) => Promise<ArchiveContents>;
import { readArchive } from "../engine/pool";
import { reportsIn } from "./archive";
import { type ModelSource, type Origin, SourceError } from "./source";

/** One of the models that ship with the page. `bytes` is the size of the file on disk. */
export type Example = {
  id: string;
  name: string;
  filename: string;
  bytes: number;
};

/** The models the page offers, written into the build by `scripts/copy-examples.mjs`. */
export const EXAMPLES: Example[] = index;

const ARCHIVE_SUFFIXES = [".omex", ".zip"];
const MODEL_SUFFIXES = [".xml", ".sbml"];

function hasSuffix(filename: string, suffixes: string[]): boolean {
  const lowered = filename.toLowerCase();
  return suffixes.some((suffix) => lowered.endsWith(suffix));
}

/**
 * Checks that what arrived is plausibly an SBML document.
 *
 * This looks at the first non-whitespace characters rather than parsing: the page does not
 * read SBML, the module does, and a real diagnosis of a malformed document is the module's
 * to give. What this catches is the common case of something else entirely arriving, such as
 * a login page answered with 200.
 */
function requireXml(text: string, what: string): void {
  const head = text.trimStart().slice(0, 200);
  if (!head.startsWith("<")) {
    const sample = head.slice(0, 40).replace(/\s+/gu, " ").trim();
    throw new SourceError(
      `What ${what} gave does not look like XML. It begins with ${JSON.stringify(sample)}.`,
    );
  }
  if (/^<(!doctype\s+html|html[\s>])/iu.test(head)) {
    throw new SourceError(
      `${what} answered with an HTML page rather than a model. It may be a sign-in page or ` +
        "an error page dressed up as a success.",
    );
  }
}

function sourceOf(text: string, filename: string, origin: Origin, what: string): ModelSource {
  requireXml(text, what);
  return { text, filename, origin };
}

/** The last segment of a URL's path, which is the filename a report will carry. */
function filenameOf(url: URL): string {
  const last = url.pathname.split("/").filter(Boolean).pop();
  return last === undefined || last === "" ? "model.xml" : decodeURIComponent(last);
}

// Allow large models while bounding the bytes held before parsing. For archives this
// limits the ZIP itself, not its expanded entries. HTTP compression is decoded by fetch.
const MAX_INPUT_BYTES = 64 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 60_000; // One minute total, including the response body.

function checkSize(bytes: number): void {
  if (bytes > MAX_INPUT_BYTES) {
    throw new SourceError("The model or archive exceeds the 64 MiB file size limit.");
  }
}

async function download(source: URL | Example): Promise<Uint8Array> {
  const controller = new AbortController();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const cancel = (): void => {
    controller.abort();
    void reader?.cancel().catch(() => undefined);
  };
  const timer = setTimeout(cancel, DOWNLOAD_TIMEOUT_MS);
  try {
    const url =
      source instanceof URL ? source : `${import.meta.env.BASE_URL}examples/${source.filename}`;
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: "same-origin",
      referrerPolicy: "no-referrer",
      redirect: "follow",
    });
    reader = response.body?.getReader();
    if (!response.ok) {
      throw new SourceError(
        source instanceof URL
          ? `${source.host} answered ${response.status} ${response.statusText} for that link.`
          : `The example ${source.name} is missing from this build (${response.status}).`,
      );
    }
    // The header can reject a download early, but never trust it for allocation or acceptance.
    checkSize(Number(response.headers.get("Content-Length")));
    if (!reader) return new Uint8Array();

    // Grow geometrically so even tiny chunks cannot build up an unbounded list of objects.
    let bytes = new Uint8Array();
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      controller.signal.throwIfAborted();
      if (done) return bytes.subarray(0, size);
      const next = size + value.byteLength;
      checkSize(next);
      if (next > bytes.length) {
        const larger = new Uint8Array(Math.min(MAX_INPUT_BYTES, Math.max(next, bytes.length * 2)));
        larger.set(bytes);
        bytes = larger;
      }
      bytes.set(value, size);
      size = next;
    }
  } catch (cause) {
    if (controller.signal.aborted) {
      throw new SourceError(
        "The download timed out after 60 seconds. Try again or drop a local file here.",
        { cause },
      );
    }
    cancel();
    if (cause instanceof SourceError) throw cause;
    if (!(source instanceof URL)) {
      throw new SourceError(`Could not download the example ${source.name}.`, { cause });
    }
    // Browsers report offline, DNS and cross-origin failures with the same TypeError.
    throw new SourceError(
      `The page could not read ${source.host}. Either that host does not exist or cannot be ` +
        "reached, or it does not allow another site to read its files, which a host has to " +
        "permit for a browser to fetch across origins. Check the link, then download the " +
        "file and drop it here instead.",
      { cause },
    );
  } finally {
    clearTimeout(timer);
    reader?.releaseLock();
  }
}

/**
 * Fetches a model from a link.
 *
 * This is the page's only outbound request after it has loaded, and a visitor asked for it.
 * A host has to permit the read: a browser will not fetch across sites without it, and the
 * page cannot change that, so the refusal says so instead of passing on the browser's own
 * uninformative message.
 */
export async function loadFromUrl(url: string): Promise<ModelSource> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (cause) {
    throw new SourceError(`${JSON.stringify(url)} is not a URL.`, { cause });
  }

  if (parsed.protocol !== "https:") {
    throw new SourceError(
      `A model can only be fetched over https, and this link is ${parsed.protocol.replace(":", "")}. ` +
        "The page's content security policy allows nothing else. Download the file and drop it here instead.",
    );
  }

  const filename = filenameOf(parsed);

  const bytes = await download(parsed);
  if (hasSuffix(filename, ARCHIVE_SUFFIXES)) {
    return await openArchive(bytes, filename, "url");
  }
  return sourceOf(new TextDecoder().decode(bytes), filename, "url", parsed.host);
}

/**
 * Reads a model the visitor chose or dropped. Nothing leaves the browser.
 *
 * A COMBINE archive is opened rather than refused: the model comes out of it, and so do
 * any FROG reports it already carries, because someone who brings an archive with a report
 * in it is usually asking whether this engine gets the same answers.
 */
export async function loadFromFile(
  file: File,
  read: ArchiveReader = readArchive,
): Promise<ModelSource> {
  checkSize(file.size);
  if (hasSuffix(file.name, ARCHIVE_SUFFIXES)) {
    return await openArchive(new Uint8Array(await file.arrayBuffer()), file.name, "upload", read);
  }
  if (!hasSuffix(file.name, MODEL_SUFFIXES)) {
    throw new SourceError(
      `${file.name} is not an SBML document. The page reads .xml and .sbml files, and ` +
        `.omex and .zip archives.`,
    );
  }
  return sourceOf(await file.text(), file.name, "upload", file.name);
}

/**
 * The model inside an archive, with whatever FROG reports sit beside it.
 *
 * The engine reads it, in a worker: which entry is the model and which files are a report
 * are decided by the manifest's format URIs, and that is the engine's reading of the
 * format rather than the page's guess at it.
 */
async function openArchive(
  bytes: Uint8Array,
  name: string,
  origin: Origin = "upload",
  read: ArchiveReader = readArchive,
): Promise<ModelSource> {
  let contents: ArchiveContents;
  try {
    contents = await read(bytes);
  } catch (error) {
    // The engine refuses an archive with no model in words of its own, which say more than
    // anything the page could add; anything else is a file that is not an archive.
    const said = error instanceof Error ? error.message : String(error);
    throw new SourceError(`${name} could not be read as a COMBINE archive: ${said}`, {
      cause: error,
    });
  }
  const reports = reportsIn(contents);
  const source = sourceOf(contents.model, contents.filename, origin, name);
  return { ...source, reports };
}

/** Loads one of the models that ship with the page, from the page's own origin. */
export async function loadExample(id: string): Promise<ModelSource> {
  const example = EXAMPLES.find((candidate) => candidate.id === id);
  if (example === undefined) {
    const known = EXAMPLES.map((candidate) => candidate.id).join(", ");
    throw new SourceError(`There is no example called ${JSON.stringify(id)}. There is ${known}.`);
  }

  const bytes = await download(example);
  return { text: new TextDecoder().decode(bytes), filename: example.filename, origin: "example" };
}
