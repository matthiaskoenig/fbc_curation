import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { assemble } from "../../scripts/assemble-pages.mjs";

let root: string;
let app: string;
let docs: string;
let out: string;

/** Writes a file and every directory above it. */
async function put(path: string, body: string): Promise<void> {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, body);
}

/** The file's contents, or false when it is not there. */
async function exists(path: string): Promise<string | false> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return false;
  }
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "assemble-"));
  app = join(root, "app");
  docs = join(root, "docs");
  out = join(root, "out");
  await put(join(app, "index.html"), "<!doctype html>app\n");
  await put(join(app, "assets", "app.js"), "export {};\n");
  await put(join(app, "assets", "fbc_core.wasm"), "\0asm");
  await put(join(docs, "index.html"), "<!doctype html>docs\n");
  await put(join(docs, "css", "x.css"), "body{}\n");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("assemble", () => {
  it("puts the application at the root", async () => {
    await assemble({ app, docs, out });
    expect(await readFile(join(out, "index.html"), "utf8")).toBe("<!doctype html>app\n");
  });

  it("puts the documentation under docs", async () => {
    await assemble({ app, docs, out });
    expect(await readFile(join(out, "docs", "index.html"), "utf8")).toBe("<!doctype html>docs\n");
  });

  it("keeps nested assets of both", async () => {
    await assemble({ app, docs, out });
    expect(await exists(join(out, "assets", "app.js"))).not.toBe(false);
    expect(await exists(join(out, "docs", "css", "x.css"))).not.toBe(false);
  });

  it("copies the wasm module", async () => {
    await assemble({ app, docs, out });
    expect(await exists(join(out, "assets", "fbc_core.wasm"))).not.toBe(false);
  });

  it("writes .nojekyll", async () => {
    await assemble({ app, docs, out });
    expect(await exists(join(out, ".nojekyll"))).not.toBe(false);
  });

  it("writes no CNAME when no domain is given", async () => {
    await assemble({ app, docs, out });
    expect(await exists(join(out, "CNAME"))).toBe(false);
  });

  it("writes the CNAME when a domain is given", async () => {
    await assemble({ app, docs, out, domain: "runfrog.de" });
    expect(await readFile(join(out, "CNAME"), "utf8")).toBe("runfrog.de\n");
  });

  it("refuses an application file that would collide with docs", async () => {
    await put(join(app, "docs", "x.html"), "collision\n");
    await expect(assemble({ app, docs, out })).rejects.toThrow(/docs\/x\.html/);
    expect(await exists(join(out, "index.html"))).toBe(false);
  });

  it("refuses a missing documentation directory without destroying the old output", async () => {
    await put(join(out, "index.html"), "the previous deploy");
    await expect(assemble({ app, docs: join(root, "nowhere"), out })).rejects.toThrow(/nowhere/);
    // The check has to happen before anything is removed, or a failed documentation build
    // leaves a published directory holding the application and no documentation at all.
    expect(await exists(join(out, "index.html"))).toBe("the previous deploy");
  });

  it("refuses a missing application directory the same way", async () => {
    await put(join(out, "index.html"), "the previous deploy");
    await expect(assemble({ app: join(root, "nowhere"), docs, out })).rejects.toThrow(/nowhere/);
    expect(await exists(join(out, "index.html"))).toBe("the previous deploy");
  });

  it("refuses an application directory with no index.html", async () => {
    await rm(join(app, "index.html"));
    await expect(assemble({ app, docs, out })).rejects.toThrow(/index\.html/);
  });

  it("empties a stale output directory first", async () => {
    await put(join(out, "old.html"), "stale\n");
    await assemble({ app, docs, out });
    expect(await exists(join(out, "old.html"))).toBe(false);
  });
});
