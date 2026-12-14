import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { APP_COMMIT, APP_VERSION, COMMIT_URL, DOCS_URL, REPOSITORY_URL } from "../../src/build";

describe("the build information", () => {
  it("carries the version of the package the page ships with", () => {
    const python = readFileSync(resolve(process.cwd(), "../src/fbc_curation/__init__.py"), "utf8");
    const declared = /__version__\s*=\s*"([^"]+)"/u.exec(python)?.[1];
    // One source of truth: bump-my-version moves the Python version, and the footer follows
    // it rather than carrying a second number that drifts.
    expect(APP_VERSION).toBe(declared);
  });

  it("carries a commit, or nothing when the build had none", () => {
    expect(typeof APP_COMMIT).toBe("string");
    if (APP_COMMIT !== "") {
      expect(APP_COMMIT).toMatch(/^[0-9a-f]{40}$/u);
    }
  });

  it("links a commit on the repository it was built from", () => {
    expect(COMMIT_URL("a".repeat(40))).toBe(`${REPOSITORY_URL}/commit/${"a".repeat(40)}`);
  });

  it("points at the documentation under the site it is published with", () => {
    // Relative, because the page is served from the project root on github.io today and
    // from runfrog.de later, and the documentation sits under /docs/ of whichever it is.
    expect(DOCS_URL).toBe("./docs/");
  });
});
