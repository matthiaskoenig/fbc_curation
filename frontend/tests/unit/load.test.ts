import { afterEach, describe, expect, it, vi } from "vitest";

import { EXAMPLES, loadFromFile, loadFromUrl } from "../../src/model/load";
import { SourceError } from "../../src/model/source";

const SBML = '<?xml version="1.0"?>\n<sbml level="3" version="1"><model id="m"/></sbml>\n';

/** Makes `fetch` answer once with this body, as a real `Response` would. */
function answers(body: string, init?: ResponseInit): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, init)),
  );
}

/** Makes `fetch` reject the way a browser does when a host refuses a cross-origin read. */
function refuses(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("loadFromUrl", () => {
  it("refuses a url that is not https", async () => {
    await expect(loadFromUrl("http://example.org/m.xml")).rejects.toThrow(SourceError);
    await expect(loadFromUrl("http://example.org/m.xml")).rejects.toThrow(/https/);
  });

  it("explains a cross-origin refusal", async () => {
    refuses();
    const error = await loadFromUrl("https://example.org/m.xml").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).message).toMatch(/allow/i);
    expect((error as SourceError).message).not.toMatch(/^Failed to fetch$/);
  });

  it("does not blame a host for a failure that may be the link itself", async () => {
    refuses();
    const error = await loadFromUrl("https://no-such-host.invalid/m.xml").catch((e: unknown) => e);
    const message = (error as SourceError).message;
    // A browser gives the same TypeError for a refused read, a host that does not exist and
    // a browser that is offline. Saying only the first sends people to check the wrong thing.
    expect(message).toMatch(/no-such-host\.invalid/);
    expect(message).toMatch(/exist|reach|offline/i);
    expect(message).toMatch(/allow|permit/i);
  });

  it("names what arrived rather than the host when a body is not xml", async () => {
    answers("not xml at all");
    const error = await loadFromUrl("https://example.org/m.xml").catch((e: unknown) => e);
    const message = (error as SourceError).message;
    expect(message).not.toMatch(/^example\.org does not look like XML/);
    expect(message).toMatch(/example\.org/);
    expect(message).toMatch(/not xml at all/);
  });

  it("refuses a 404", async () => {
    answers("not here", { status: 404, statusText: "Not Found" });
    await expect(loadFromUrl("https://example.org/m.xml")).rejects.toThrow(/404/);
  });

  it("refuses an html body answered with 200", async () => {
    answers("<!doctype html>\n<html><body>sign in</body></html>");
    await expect(loadFromUrl("https://example.org/m.xml")).rejects.toThrow(/html/i);
  });

  it("accepts an sbml body", async () => {
    answers(SBML);
    await expect(loadFromUrl("https://example.org/m.xml")).resolves.toEqual({
      text: SBML,
      filename: "m.xml",
      origin: "url",
    });
  });

  it("takes the filename from the url path", async () => {
    answers(SBML);
    const source = await loadFromUrl("https://example.org/models/iJR904.xml?ref=main");
    expect(source.filename).toBe("iJR904.xml");
  });

  it("refuses an archive at a url, the same way an upload is refused", async () => {
    answers("PK\u0003\u0004 not really a zip");
    await expect(loadFromUrl("https://example.org/m.omex")).rejects.toThrow(/archive/i);
  });
});

describe("loadFromFile", () => {
  const file = (name: string, body: string) => new File([body], name);

  it("accepts an .xml upload", async () =>
    expect(await loadFromFile(file("iJR904.xml", SBML))).toEqual({
      text: SBML,
      filename: "iJR904.xml",
      origin: "upload",
    }));

  it("accepts an .sbml upload", async () =>
    expect((await loadFromFile(file("m.sbml", SBML))).filename).toBe("m.sbml"));

  it("refuses an .omex upload", async () => {
    const error = await loadFromFile(file("m.omex", "PK")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).message).toMatch(/archive/i);
    expect((error as SourceError).message).not.toMatch(/#\d/);
  });

  it("refuses a .zip upload the same way", async () =>
    await expect(loadFromFile(file("m.zip", "PK"))).rejects.toThrow(/archive/i));

  it("refuses a file that is not xml at all", async () =>
    await expect(loadFromFile(file("notes.txt", "hello"))).rejects.toThrow(/notes\.txt/));
});

describe("EXAMPLES", () => {
  it("lists three examples", () =>
    expect(EXAMPLES.map((example) => example.id)).toEqual([
      "e_coli_core",
      "e_coli_core_no_genes",
      "iJR904",
    ]));

  it("knows how big each one is", () => {
    for (const example of EXAMPLES) {
      expect(example.bytes, example.id).toBeGreaterThan(0);
    }
  });
});
