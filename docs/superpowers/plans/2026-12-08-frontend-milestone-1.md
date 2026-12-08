# FROG Website, Milestone 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static Vue site that takes an SBML fbc model or a COMBINE archive by URL, upload or example, shows the FROG reports an archive already holds, computes the four FROG tables in web workers with honest progress and a working cancel, and shows them as browsable tables, published alongside the Zensical documentation on GitHub Pages.

**Architecture:** A Vite-built Vue 3 single page application in `frontend/`, with hash routing so a static host needs no rewrite rules. Two WebAssembly modules with disjoint subjects: `pymetadata-core` for the zip and the manifest, `fbc-core` for the FROG format. All analysis and all archive work happen in web workers. Exactly two files in `src/` may import a module: `src/engine/engine.ts` and `src/archive/archive.ts`, enforced by an ESLint rule. The page serialises nothing, compares nothing, and parses no SBML.

**Tech Stack:** Vue 3 (composition API, SFC), Vite, TypeScript, `vue-router` with hash history, Pinia, Tailwind 4, Vitest, Playwright, `fbc-core` and `pymetadata-core` from npm.

**Spec:** `docs/superpowers/specs/2026-12-08-frontend-wasm-vue-design.md`

## Scope

This plan is the spec's first milestone: everything buildable against the published
`fbc-core@0.1.1` and `pymetadata-core@0.5.0`.

Archives are in. Uploading an archive, reading its manifest, pulling the model out
and browsing the FROG reports already inside it all need only the archive module,
which is published and complete for the purpose.

**Adding a newly computed report to an archive is not in, and cannot be.** It needs
the report assembled, its metadata built, and `frog.json` and the five TSVs
serialised into located, formatted bytes. That is `fbc-core` work, and the
repository has no branch for any of it. The page cannot close the gap itself:
writing those files in TypeScript is the spec's main anti-goal and is how the
format would drift from Python's. **That work needs scheduling in the `fbc-core`
repository before this feature can exist.** The same blocker holds the comparison
and the archive download.

That work is scheduled: `matthiaskoenig/fbc-core` issues
[#5](https://github.com/matthiaskoenig/fbc-core/issues/5) the report, its metadata
and the files it consists of, [#6](https://github.com/matthiaskoenig/fbc-core/issues/6)
the comparison, [#7](https://github.com/matthiaskoenig/fbc-core/issues/7) the parsed
model handle and `describe`, and [#8](https://github.com/matthiaskoenig/fbc-core/issues/8)
the core count flag. Each line in the deferred list below names the issue it waits
on.

The spec's second milestone gets its own plan once those contract items land.
Writing TDD steps against signatures nobody has agreed to would be fiction. What it
covers is listed at the end of this document with each line's blocker.

Milestone 1 does not touch `src/`. The Python slimming belongs to the `fbc-core`
backend branch, per the spec's non-goals.

## Global Constraints

- Everything new lives under `frontend/`, except `.github/workflows/docs.yml`, `.github/workflows/main.yml` and `zensical.toml`.
- Node `>=24`. The repository's toolchain is Node 24.21.0, npm 12.1.0.
- `fbc-core` from npm, floor `>=0.1.1`. `pymetadata-core` from npm, floor `>=0.5.0`.
- Only `src/engine/engine.ts` may import `fbc-core`, and only `src/archive/archive.ts` may import `pymetadata-core`. An ESLint `no-restricted-imports` rule enforces both.
- No runtime dependency that touches the FROG format or the zip format. The page does not serialise, compare, or reformat a number.
- No analysis and no archive work on the main thread, ever, not even for a small model.
- Vite `base: "./"`, so the build does not depend on the prefix it is served under.
- `vue-router` uses `createWebHashHistory()`. `?url=` and `?example=` sit before the `#`.
- Content security policy is a `<meta http-equiv="Content-Security-Policy">` element in `index.html`, with exactly these directives: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https:; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`.
- Published layout: the application at the root, Zensical's output under `docs/`, plus `.nojekyll`.
- Zensical `site_url` becomes `https://runfrog.de/docs/`.
- No em dash character in any source file, comment, commit message or user-visible string. Use a plain dash.
- Milestone 1 offers no download and writes no archive. The word for what a run produces is "tables", never "report"; a report read out of an archive is a report, because it is one.

## Review Focus

Five failure modes the spec implies that no task's happy path exercises, most likely to bite first.

1. **A model with no fbc package, or no objective.** The module refuses it; the page must say what is wrong rather than show four empty tables. Test in Task 3.
2. **An `.omex` upload that is not a readable archive**, because it is a renamed file or truncated. The archive module's `malformed` has to reach the visitor as a sentence about the file. Test in Task 4.
3. **An archive with no SBML master entry.** Nothing can be run; the page must say so and still let the reports inside be browsed. Test in Task 4.
4. **`?url=` to a host that does not allow cross-origin reads.** The page must say the host has to permit it; `Failed to fetch` tells the visitor nothing. Test in Task 5.
5. **A worker that dies under memory pressure.** The run fails with a reason naming the worker, and is not retried into a slow loop. Test in Task 6.

---

## File Structure

```
frontend/
  package.json                     scripts, deps, engines
  vite.config.ts                   base "./", vue + tailwind plugins
  vitest.config.ts                 jsdom for component tests, node for the rest
  playwright.config.ts
  tsconfig.json, tsconfig.app.json, tsconfig.node.json
  eslint.config.js                 including the two import restrictions
  index.html                       the CSP meta lives here
  scripts/
    copy-examples.mjs              the example models and archives into public/
    report-types.mjs               src/types/frog.ts from the FROG json schema
    assemble-pages.mjs             frontend/dist + site/ into one pages/ directory
  public/examples/                 generated, git-ignored
  src/
    main.ts, App.vue, router.ts    the shell
    theme.ts                       light/dark, read and written by the settings store
    engine/engine.ts               the only importer of fbc-core
    engine/worker.ts               one worker: holds an engine, answers task messages
    engine/pool.ts                 scheduling, events, cancel
    engine/plan.ts                 which tasks a run consists of
    archive/archive.ts             the only importer of pymetadata-core
    archive/worker.ts              one worker, one archive
    archive/reports.ts             finding and reading the reports in an archive
    model/source.ts                ModelSource, ArchiveSource, reading the query
    model/load.ts                  the three doors
    types/frog.ts                  generated, do not edit
    stores/run.ts                  run state and progress
    stores/archive.ts              the opened archive and what is in it
    stores/settings.ts             worker count and theme, persisted
    pages/HomePage.vue             the three doors
    pages/ArchivePage.vue          what the archive holds, and its reports
    pages/RunPage.vue              progress, then the tables
    components/DropZone.vue, UrlField.vue, ExampleList.vue
    components/RunProgress.vue
    components/DataTable.vue       virtualised rows, filter, sort
    components/TableTabs.vue
    components/ReportList.vue, MetadataPanel.vue
  tests/
    unit/*.test.ts
    e2e/*.spec.ts
```

The two module boundaries are one file each. The concurrency is one file. Each
store is the state several views share. Files that change together live together:
the three doors in `model/`, the engine with its worker and pool, the archive with
its worker and its reports.

---

### Task 1: Scaffold, shell and policy

**Files:**
- Create: `frontend/package.json`, `frontend/vite.config.ts`, `frontend/vitest.config.ts`, `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json`, `frontend/eslint.config.js`, `frontend/.gitignore`, `frontend/index.html`, `frontend/src/main.ts`, `frontend/src/App.vue`, `frontend/src/router.ts`, `frontend/src/theme.ts`, `frontend/src/pages/HomePage.vue`, `frontend/src/pages/RunPage.vue`, `frontend/src/pages/ArchivePage.vue`
- Test: `frontend/tests/unit/shell.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `router` from `src/router.ts`, with named routes `home` at `/`, `archive` at `/archive`, `run` at `/run`. `applyTheme(theme: "light" | "dark" | "system"): void` in `src/theme.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
// frontend/tests/unit/shell.test.ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { router } from "../../src/router";

const DIRECTIVES = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "connect-src 'self' https:", "worker-src 'self'",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'",
];

describe("the policy", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  it.each(DIRECTIVES)("states %s", (d) => expect(html).toContain(d));
  it("states it in a meta element", () =>
    expect(html).toMatch(/<meta\s+http-equiv="Content-Security-Policy"/));
});

describe("the router", () => {
  it("uses hash history", () => expect(router.options.history.base).toBe(""));
  it.each([["home", "#/"], ["archive", "#/archive"], ["run", "#/run"]])(
    "resolves %s", (name, href) =>
      expect(router.resolve({ name }).href).toBe(href));
  it("sends an unknown path home", () =>
    expect(router.resolve("/nothing/here").name).toBe("home"));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit`
Expected: FAIL, the module `../../src/router` cannot be resolved.

- [ ] **Step 3: Create the project**

`npm init` by hand rather than a generator, so nothing unused arrives. Dependencies: `vue`, `vue-router`, `pinia`, `fbc-core`, `pymetadata-core`. Dev dependencies: `vite`, `@vitejs/plugin-vue`, `typescript`, `vue-tsc`, `vitest`, `@vue/test-utils`, `jsdom`, `tailwindcss`, `@tailwindcss/vite`, `eslint`, `typescript-eslint`, `eslint-plugin-vue`, `prettier`, `eslint-config-prettier`, `@types/node`, `@playwright/test`, `json-schema-to-typescript`.

Scripts: `dev`, `build` (`vue-tsc --noEmit -p tsconfig.app.json && vite build`), `typecheck`, `lint`, `format`, `test:unit`, `test:e2e`.

`engines.node` is `>=24`. `vite.config.ts` sets `base: "./"` and registers the Vue and Tailwind plugins. `frontend/.gitignore` covers `node_modules`, `dist`, `public/examples`, `test-results`.

`eslint.config.js` carries the two `no-restricted-imports` rules from Global Constraints, each with an `ignores` for the one file allowed to import that module. Add them now, before there is anything to restrict, so no later task can quietly reach past a boundary.

- [ ] **Step 4: Write `index.html` with the policy meta**

The directive string is fixed in Global Constraints. Copy it verbatim; do not reorder or reword it.

- [ ] **Step 5: Write the shell**

`src/router.ts` exports `router`, built with `createRouter({ history: createWebHashHistory(), routes })`, the three named routes, and a catch-all redirecting to `home`. `src/main.ts` creates the app, installs Pinia and the router, applies the theme, and mounts. `App.vue` is a header with the site name and a `<RouterView />`. The three pages are placeholders with a heading each.

- [ ] **Step 6: Run the tests, the type check and the linter**

Run: `cd frontend && npm run test:unit && npm run typecheck && npm run lint`
Expected: PASS, no type errors, no lint errors.

- [ ] **Step 7: Commit**

```bash
git add frontend
git commit -m "feat(frontend): the shell, with hash routing and a content security policy"
```

---

### Task 2: The published layout

**Files:**
- Create: `frontend/scripts/assemble-pages.mjs`
- Modify: `.github/workflows/docs.yml`, `zensical.toml`
- Test: `frontend/tests/unit/assemble-pages.test.ts`

**Interfaces:**
- Consumes: Task 1's `frontend/dist` build output.
- Produces: `assemble({ app, docs, out, domain }): Promise<void>` from `frontend/scripts/assemble-pages.mjs`. `app` and `docs` are directories to read, `out` the directory to write. `domain` is optional; when given, a `CNAME` holding it is written.

- [ ] **Step 1: Write the failing test**

```ts
// frontend/tests/unit/assemble-pages.test.ts
// Builds fixture directories under a temp dir, assembles, asserts the layout.
it("puts the application at the root", /* out/index.html equals app/index.html */);
it("puts the documentation under docs", /* out/docs/index.html equals docs/index.html */);
it("keeps nested assets of both", /* out/assets/app.js and out/docs/css/x.css exist */);
it("copies the wasm modules", /* out/assets/fbc_core.wasm exists */);
it("writes .nojekyll", /* out/.nojekyll exists */);
it("writes no CNAME when no domain is given", /* out/CNAME does not exist */);
it("writes the CNAME when a domain is given", /* out/CNAME is "runfrog.de\n" */);
it("refuses an application file that would collide with docs",
   /* app/docs/x.html present: rejects naming the path, and writes nothing */);
it("empties a stale output directory first", /* a pre-existing out/old.html is gone */);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd frontend && npm run test:unit -- assemble-pages`
Expected: FAIL, `assemble` is not exported.

- [ ] **Step 3: Implement `assemble({ app, docs, out, domain })` in `frontend/scripts/assemble-pages.mjs`**

Plain `node:fs/promises`, no dependency. The collision check runs before anything is written, so a failure leaves no half-assembled directory. The file is both a module and a command line entry point, reading `--app`, `--docs`, `--out` and `--domain`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd frontend && npm run test:unit -- assemble-pages`
Expected: PASS, 9 tests.

- [ ] **Step 5: Change the workflow and the documentation's address**

`.github/workflows/docs.yml` gains a Node 24 setup step, `npm ci` and `npm run build` in `frontend`, and replaces the `upload-pages-artifact` path with a step running `node frontend/scripts/assemble-pages.mjs --app frontend/dist --docs site --out pages`, uploading `pages`. Do not pass `--domain` yet; that is Task 11, which waits on DNS. Pin any new action to a tag that exists, as the repository's other workflows do.

`zensical.toml`: `site_url` becomes `https://runfrog.de/docs/`.

- [ ] **Step 6: Verify the assembly end to end locally**

Run: `cd frontend && npm run build && cd .. && uv run zensical build --clean && node frontend/scripts/assemble-pages.mjs --app frontend/dist --docs site --out /datam2/tmp/pages-check && ls /datam2/tmp/pages-check /datam2/tmp/pages-check/docs | head -20`
Expected: `index.html` and `assets/` at the root, `docs/index.html` present, `.nojekyll` present, no `CNAME`.

- [ ] **Step 7: Commit**

```bash
git add frontend .github/workflows/docs.yml zensical.toml
git commit -m "feat(frontend): publish the application at the root and the documentation under /docs/"
```

---

### Task 3: The engine facade

**Files:**
- Create: `frontend/src/engine/engine.ts`, `frontend/src/types/table.ts`
- Test: `frontend/tests/unit/engine.test.ts`

**Interfaces:**
- Consumes: the `fbc-core` npm package, whose `load(source)` instantiates the module and returns an object with `fba`, `fva`, `reactionDeletion`, `geneDeletion` and `frog`. Note that `fbc-core`'s `load` instantiates the *module*; it is not the parsed-model handle the spec asks for, which does not exist yet.
- Produces:
  - `type TableName = "objective" | "fva" | "reactionDeletion" | "geneDeletion"`
  - `type Cell = string | number | null`
  - `type Row = Record<string, Cell>`
  - `type Engine = { run(table: TableName, modelText: string): Promise<Row[]> }`
  - `type Column = { key: string; label: string; numeric: boolean }` lives in `src/types/table.ts`, not here, because the archive's report columns are the same kind of thing and neither side should import the other. Create that file in this task.
  - `createEngine(wasm: string | URL | ArrayBuffer): Promise<Engine>`
  - `class EngineError extends Error`
  - `COLUMNS: Record<TableName, Column[]>`, the columns each table's rows carry, taken from what the module returns.

- [ ] **Step 1: Write the failing tests**

Real module, no stub: `fbc-core` runs under Node. The models are read from `src/fbc_curation/resources/examples/models/`.

```ts
// frontend/tests/unit/engine.test.ts
it("gives one objective row for e_coli_core", /* rows.length 1, row.status "optimal",
   row.objective_id a non-empty string, row.value a finite number */);
it("gives one fva row per reaction", /* 95 rows, each with reaction, flux, status,
   minimum, maximum */);
it("gives one reaction deletion row per reaction", /* 95 rows: id, status, value */);
it("gives no gene deletion rows for a model with no genes",
   /* e_coli_core_no_genes.xml: geneDeletion returns [] */);
it("reports the module's own reason for a document that is not sbml",
   /* "<nope/>" rejects EngineError, message is the module's, not a generic one */);
it("reports a reason for a model with no fbc package",
   /* an inline SBML core-only document rejects EngineError, message names what is
      missing */);
it("carries the solver's own word for an infeasible objective",
   /* an inline fbc model with contradictory bounds: status is "infeasible", and
      value, minimum and maximum are null rather than 0 */);
it("names every column its rows carry", /* for each TableName, the keys of the first
   row equal the keys in COLUMNS[table] */);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit -- engine`
Expected: FAIL, `createEngine` is not exported.

- [ ] **Step 3: Implement `createEngine` in `src/engine/engine.ts`**

A thin map from `TableName` to the wrapper's method, with the subset arguments left absent so each call covers the whole model, and `FbcCoreError` rewrapped as `EngineError` with the module's message preserved. `COLUMNS` is a literal, because the four shapes are fixed by the module's current ABI and the spec forbids the page from enriching them: `objective` carries `objective_id`, `status`, `value`; `fva` carries `reaction`, `flux`, `status`, `minimum`, `maximum`; both deletions carry `id`, `status`, `value`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit -- engine && npm run lint`
Expected: PASS, 8 tests, and the lint rule confirms no other file imports `fbc-core`.

- [ ] **Step 5: Commit**

```bash
git add frontend
git commit -m "feat(frontend): the one file that calls the fbc-core module"
```

---

### Task 4: The archive module

**Files:**
- Create: `frontend/src/archive/archive.ts`, `frontend/src/archive/worker.ts`
- Create: `frontend/scripts/copy-examples.mjs`
- Modify: `frontend/package.json` (an `examples` script, and `predev` and `prebuild` running it)
- Test: `frontend/tests/unit/archive.test.ts`

**Interfaces:**
- Consumes: `pymetadata-core`, whose `createRuntime({ module })` gives a runtime with `open(bytes)`, `create()`, `manifest()`, `entry(location)`, `setEntry(location, format, master, bytes)`, `removeEntry(location)` and `write()`, and which throws `OmexError` with a `kind`. One runtime holds one archive.
- Produces:
  - `type Entry = { location: string; format: string; master: boolean }`
  - `type Archive = { manifest(): Entry[]; entry(location: string): Uint8Array; text(location: string): string; close(): void }`
  - `openArchive(bytes: Uint8Array, wasm: string | URL | ArrayBuffer): Promise<Archive>`
  - `class ArchiveError extends Error` with a `kind: string` copied from `OmexError`
  - `masterModel(entries: Entry[]): Entry | null`, the master entry whose location ends `.xml` or `.sbml`, or the only such entry when none is master, or `null`

- [ ] **Step 1: Write the failing tests**

Real module and the real example archives from `src/fbc_curation/resources/examples/`.

```ts
// frontend/tests/unit/archive.test.ts
it("lists the entries of an archive",
   /* models/e_coli_core.omex: manifest() has an entry whose location ends
      e_coli_core.xml, with master true */);
it("gives a member's bytes", /* entry(thatLocation) is a Uint8Array starting "<?xml" */);
it("gives a member's text", /* text(thatLocation) contains "<sbml" */);
it("finds the master model", /* masterModel(entries).location ends e_coli_core.xml */);
it("finds the only model when none is marked master",
   /* a hand-built fixture: the single .xml entry is returned */);
it("finds no model when the archive holds none",
   /* a fixture with only a README: masterModel returns null */);
it("refuses bytes that are not an archive",
   /* the SBML file's own bytes: rejects ArchiveError, kind "malformed", and the
      message is a sentence about the file rather than the kind alone */);
it("refuses a truncated archive", /* the first 200 bytes of a real .omex: kind
   "malformed" */);
it("reports a location that is not in the archive",
   /* entry("./nope.txt") throws ArchiveError, kind "not_found", message names the
      location */);
it("marks a runtime spent after a trap", /* the loader's `spent` reaches the caller as
   ArchiveError with kind "spent", and a new archive can still be opened */);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit -- archive`
Expected: FAIL, `openArchive` is not exported.

- [ ] **Step 3: Write `frontend/scripts/copy-examples.mjs`**

Copies from `src/fbc_curation/resources/examples/`: the three models `{e_coli_core, e_coli_core_no_genes, iJR904}.xml`, the archives `models/{e_coli_core, iJR904}.omex`, and `frogs/e_coli_core_FROG.omex`, into `frontend/public/examples/`. Writes `frontend/public/examples/index.json`, an array of `{ id, name, filename, kind: "model" | "archive", bytes }`. A `--check` flag exits non-zero when the copies are missing or differ, so CI catches a stale build.

- [ ] **Step 4: Implement `openArchive` in `src/archive/archive.ts` and the worker**

`archive.ts` wraps one runtime, maps `OmexError` to `ArchiveError` keeping `kind` and prefixing a sentence that says what the visitor can do about it, and exposes `text` as a `TextDecoder` over `entry`. `masterModel` is a pure function over entries, tested without a module.

`archive/worker.ts` holds one runtime and answers messages: `{ op: "open", bytes }`, `{ op: "manifest" }`, `{ op: "text", location }`, `{ op: "entry", location }`. It is a module worker. One archive per worker, per the module's own rule.

This file is the only one in `src/` that may import `pymetadata-core`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit -- archive && npm run lint`
Expected: PASS, 10 tests, and the lint rule confirms no other file imports `pymetadata-core`.

- [ ] **Step 6: Commit**

```bash
git add frontend
git commit -m "feat(frontend): the one file that calls the pymetadata-core module"
```

---

### Task 5: Getting a model or an archive in

**Files:**
- Create: `frontend/src/model/source.ts`, `frontend/src/model/load.ts`, `frontend/src/components/DropZone.vue`, `frontend/src/components/UrlField.vue`, `frontend/src/components/ExampleList.vue`
- Modify: `frontend/src/pages/HomePage.vue`
- Test: `frontend/tests/unit/source.test.ts`, `frontend/tests/unit/load.test.ts`

**Interfaces:**
- Consumes: Task 1's router, Task 4's `copy-examples.mjs` output and its `EXAMPLES` index.
- Produces, from `src/model/source.ts`:
  - `type ModelSource = { kind: "model"; text: string; filename: string; origin: Origin }`
  - `type ArchiveSource = { kind: "archive"; bytes: Uint8Array; filename: string; origin: Origin }`
  - `type Origin = "upload" | "url" | "example"`
  - `type Source = ModelSource | ArchiveSource`
  - `type QueryEntry = { kind: "url"; url: string } | { kind: "example"; id: string } | null`
  - `entryFromQuery(search: string): QueryEntry`
  - `class SourceError extends Error`
  - From `src/model/load.ts`: `loadFromUrl(url: string): Promise<Source>`, `loadFromFile(file: File): Promise<Source>`, `loadExample(id: string): Promise<Source>`, `EXAMPLES: { id: string; name: string; filename: string; kind: "model" | "archive"; bytes: number }[]`.

- [ ] **Step 1: Write the failing tests**

```ts
// frontend/tests/unit/source.test.ts
it("reads a url parameter", () =>
  expect(entryFromQuery("?url=https%3A%2F%2Fh%2Fm.xml"))
    .toEqual({ kind: "url", url: "https://h/m.xml" }));
it("reads an example parameter", () =>
  expect(entryFromQuery("?example=e_coli_core"))
    .toEqual({ kind: "example", id: "e_coli_core" }));
it("ignores an empty query", () => expect(entryFromQuery("")).toBeNull());
it("prefers url when both are given", /* ...kind is "url" */);

// frontend/tests/unit/load.test.ts   (fetch stubbed per test)
it("refuses a url that is not https", /* rejects SourceError, message names the policy */);
it("explains a cross-origin refusal", /* fetch rejects TypeError: the message says the
   host has to allow reads from another site, and does not say "Failed to fetch" */);
it("refuses a 404", /* message carries the status */);
it("refuses an html body answered with 200",
   /* message says what arrived, naming html */);
it("accepts an sbml body", /* resolves kind "model", filename "m.xml", origin "url" */);
it("accepts an omex body", /* a .omex url resolves kind "archive" with its bytes */);
it("takes the filename from the url path",
   /* ".../models/iJR904.xml" gives "iJR904.xml" */);
it("accepts an .xml upload", /* kind "model", origin "upload" */);
it("accepts an .sbml upload", /* kind "model" */);
it("accepts an .omex upload", /* kind "archive", bytes are the file's */);
it("accepts a .zip upload as an archive", /* kind "archive" */);
it("refuses a file that is neither", /* a .txt: message says what arrived */);
it("lists the examples with their kinds", /* ids are the six copied, and
   e_coli_core_FROG has kind "archive" */);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit -- source load`
Expected: FAIL, neither module resolves.

- [ ] **Step 3: Implement `entryFromQuery` in `src/model/source.ts` and the three loaders in `src/model/load.ts`**

`URLSearchParams` for the query. The kind is decided by the suffix, and for a URL body by the suffix and then by whether the bytes begin with `PK`. In `loadFromUrl`, check the protocol before fetching, and catch the `TypeError` a blocked cross-origin fetch produces to replace its message; a body claiming to be a model is rejected unless it looks like XML, which is a check on the first non-whitespace characters and not a parse. Every rejection is a `SourceError` whose message says what arrived or what the policy is.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit -- source load`
Expected: PASS, 18 tests.

- [ ] **Step 5: Build the home page**

`UrlField.vue` is a text field and a button. `DropZone.vue` accepts a drop and a file picker over `.xml,.sbml,.omex,.zip`. `ExampleList.vue` lists `EXAMPLES` with their kinds and sizes. `HomePage.vue` holds the three, acts on `entryFromQuery(window.location.search)` when it mounts, shows a `SourceError`'s message in place, and on success routes to `archive` for an archive or `run` for a model.

- [ ] **Step 6: Run the whole suite**

Run: `cd frontend && npm run test:unit && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add frontend
git commit -m "feat(frontend): a model or an archive by url, by upload or from the examples"
```

---

### Task 6: The worker and the pool

**Files:**
- Create: `frontend/src/engine/worker.ts`, `frontend/src/engine/pool.ts`, `frontend/src/engine/plan.ts`
- Test: `frontend/tests/unit/pool.test.ts`, `frontend/tests/unit/plan.test.ts`

**Interfaces:**
- Consumes: Task 3's `createEngine`, `TableName`, `Row`, `EngineError`.
- Produces:
  - From `src/engine/plan.ts`: `type RunTask = { id: string; table: TableName }`, `planFor(): RunTask[]` returning one task per table in the order `objective`, `fva`, `reactionDeletion`, `geneDeletion`. In milestone 1 each task's `id` is its table's name, so the pool's result map is keyed by table and Task 8 can index it directly. The `id` stays a separate field because milestone 2's shards will need many ids per table.
  - From `src/engine/pool.ts`:
    - `type PoolEvent = { kind: "started"; task: string } | { kind: "finished"; task: string; rows: number; seconds: number } | { kind: "failed"; task: string; reason: string }`
    - `createPool(options: { workers: number; spawn: () => Worker }): Pool`
    - `type Pool = { run(modelText: string, tasks: RunTask[], onEvent: (e: PoolEvent) => void): Promise<Map<string, Row[]>>; cancel(): void }`
    - `class CancelledError extends Error`
  - The worker's message protocol, which `worker.ts` implements and `pool.ts` speaks: in `{ id, table, modelText }`, out `{ id, rows }` or `{ id, error }`.

- [ ] **Step 1: Write the failing tests**

`spawn` is injected, so the pool is tested against a stub worker that resolves, rejects, or never answers, with no wasm and no real `Worker`.

```ts
// frontend/tests/unit/plan.test.ts
it("runs the objective first", () => expect(planFor()[0].table).toBe("objective"));
it("covers the four tables once each", /* ids unique, tables are the four */);
it("names each task after its table", /* every task.id equals task.table */);

// frontend/tests/unit/pool.test.ts
it("returns one entry per task, keyed by task id", /* 4 tasks, 2 workers */);
it("keeps every worker busy", /* 4 tasks over 2 workers: the stub records at least 2
   in flight at once */);
it("never starts more workers than it was given", /* spawn called twice for 2 workers */);
it("emits started then finished for each task", /* 8 events, pairs in order per task */);
it("reports each task's row count and duration", /* finished.rows and finished.seconds */);
it("fails the run with the worker's reason", /* one stub answers { error: "no fbc
   package" }: the promise rejects with that message, and the remaining tasks are not
   started */);
it("does not retry a failed task", /* the stub is asked once */);
it("fails the run when a worker dies", /* the stub fires onerror: rejects with a reason
   naming the worker, not a hang */);
it("terminates every worker on cancel", /* cancel(): each stub's terminate called once */);
it("rejects with CancelledError on cancel", /* ... */);
it("exposes no partial result after a cancel", /* the rejection carries no rows */);
it("refuses a second run after a cancel", /* ... */);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit -- pool plan`
Expected: FAIL, neither module resolves.

- [ ] **Step 3: Implement the worker**

`src/engine/worker.ts` creates one engine on first message, holds it, and answers each `{ id, table, modelText }` with `{ id, rows }` or `{ id, error: message }`. One engine per worker, created once. It is a module worker, so the pool spawns it with `new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })`.

- [ ] **Step 4: Implement `createPool` in `src/engine/pool.ts` and `planFor` in `src/engine/plan.ts`**

A queue and `workers` spawned workers, each taking the next task when it answers. `cancel()` terminates all of them and rejects with `CancelledError`; a cancelled pool refuses a second `run`. A worker's `onerror` fails the run. No retries: the spec says a dead worker is a failed run with a reason, not a slow loop.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit -- pool plan`
Expected: PASS, 15 tests.

- [ ] **Step 6: Commit**

```bash
git add frontend
git commit -m "feat(frontend): a worker pool with real progress and a cancel that works"
```

---

### Task 7: The run, its progress and the settings

**Files:**
- Create: `frontend/src/stores/run.ts`, `frontend/src/stores/settings.ts`, `frontend/src/components/RunProgress.vue`
- Modify: `frontend/src/pages/RunPage.vue`, `frontend/src/main.ts` (apply the stored theme)
- Test: `frontend/tests/unit/run-store.test.ts`, `frontend/tests/unit/settings-store.test.ts`, `frontend/tests/unit/run-progress.test.ts`

**Interfaces:**
- Consumes: Task 5's `ModelSource`, Task 3's `TableName` and `Row`, Task 6's `createPool`, `planFor`, `PoolEvent`, `CancelledError`.
- Produces:
  - `useRunStore()`: `state: "idle" | "running" | "done" | "failed" | "cancelled"`; `source: ModelSource | null`; `tables: Record<TableName, { state: "waiting" | "running" | "done"; rows: number; seconds: number }>`; `results: Map<string, Row[]>`; `reason: string | null`; `elapsedSeconds: number`; `start(source: ModelSource): Promise<void>`; `cancel(): void`; `reset(): void`.
  - `useSettingsStore()`: `workers: number`, `theme: "light" | "dark" | "system"`, both persisted to `localStorage` under `runfrog.settings`; `defaultWorkers(): number` returning `hardwareConcurrency - 1` clamped to 1 and 8.

- [ ] **Step 1: Write the failing tests**

```ts
// frontend/tests/unit/settings-store.test.ts
it("defaults the worker count below the core count", /* hardwareConcurrency 8 gives 7 */);
it("never defaults below one", /* hardwareConcurrency 1 gives 1 */);
it("caps the default at eight", /* hardwareConcurrency 64 gives 8 */);
it("persists a changed worker count", /* localStorage holds it, a fresh store reads it */);
it("clamps a stored worker count that is out of range", /* 0 and 999 become 1 and 8 */);
it("ignores stored settings that are not json", /* falls back to the defaults, no throw */);
it("persists the theme", /* ... */);

// frontend/tests/unit/run-store.test.ts   (the pool is injected as a stub)
it("starts idle with every table waiting", /* ... */);
it("is running once start is called", /* ... */);
it("marks a table done when its task finishes", /* rows and seconds recorded */);
it("is done when all four tables are done", /* ... */);
it("is failed with the reason when a task fails",
   /* and the tables already done keep their counts */);
it("is cancelled after cancel, and holds no results",
   /* state "cancelled", results empty */);
it("counts elapsed seconds while running and stops when done", /* ... */);
it("can be reset and run again", /* ... */);

// frontend/tests/unit/run-progress.test.ts
it("shows one line per table", /* four lines, labelled */);
it("shows no percentage for a table that has not started",
   /* no "%" and no progress element in a waiting line */);
it("shows the row count of a finished table", /* ... */);
it("shows the elapsed time while running", /* ... */);
it("offers cancel only while running", /* ... */);
it("shows the reason when the run fails", /* a store in state "failed" with reason
   "the model carries no fbc package": that sentence is on the page, and no table
   is shown */);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit -- store run-progress`
Expected: FAIL, the stores do not resolve.

- [ ] **Step 3: Implement the two stores**

`settings.ts` reads `localStorage` once in its setup, guarded against unparseable content, and writes on change with a `watch`. `run.ts` takes the pool factory as an injectable option defaulting to `createPool`, so the tests can stub it, builds a pool with `settings.workers` workers, runs `planFor()`, and folds each `PoolEvent` into `tables`. `elapsedSeconds` ticks from an interval that is cleared when the run leaves `running`.

- [ ] **Step 4: Implement `RunProgress.vue` and wire `RunPage.vue`**

One line per table: a label, its state, its row count once finished, and its seconds. A waiting table shows nothing that could be read as progress. Beneath, the worker count, the elapsed time, and a cancel button while running. `RunPage.vue` starts the run from the store's source, or routes home when there is none.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit && npm run typecheck && npm run lint`
Expected: PASS, 21 new tests.

- [ ] **Step 6: Commit**

```bash
git add frontend
git commit -m "feat(frontend): the run, its honest progress, and the settings that persist"
```

---

### Task 8: Browsing a table

**Files:**
- Create: `frontend/src/components/DataTable.vue`, `frontend/src/components/TableTabs.vue`
- Modify: `frontend/src/pages/RunPage.vue`
- Test: `frontend/tests/unit/data-table.test.ts`

**Interfaces:**
- Consumes: Task 3's `Row` and `COLUMNS`, `Column` from `src/types/table.ts`, Task 7's `useRunStore`.
- Produces: `DataTable` with props `rows: Row[]`, `columns: Column[]`, `rowHeight?: number`. `TableTabs` with props `tabs: { key: string; label: string; rows: Row[]; columns: Column[] }[]`.

- [ ] **Step 1: Write the failing tests**

```ts
// frontend/tests/unit/data-table.test.ts
it("renders a bounded number of rows for a large table",
   /* 20000 rows: at most 60 <tr> in the body */);
it("renders later rows after a scroll", /* scrollTop for row 10000: that row's first
   cell is in the dom and row 0's is not */);
it("filters case-insensitively on any cell", /* "acald" narrows to the matching rows */);
it("shows the filtered count and the total", /* "12 of 20000" */);
it("sorts ascending then descending on a header click", /* ... */);
it("sorts nulls last in both directions", /* ... */);
it("renders a null cell as empty", /* the cell's text is "", not "null" or "NaN" */);
it("renders the solver's status as its own word", /* "infeasible" appears verbatim */);
it("keeps the filter when the sort changes", /* ... */);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd frontend && npm run test:unit -- data-table`
Expected: FAIL, the component does not resolve.

- [ ] **Step 3: Implement `DataTable.vue`**

Windowed rendering over a fixed row height: a spacer above and below the visible slice, the slice computed from `scrollTop` and the container height. No dependency; the behaviour is small and the tests pin it. Filtering is a substring match over the stringified cells; sorting is by the column's key, numeric or lexical by the column's `numeric` flag, with `null` last regardless of direction.

- [ ] **Step 4: Implement `TableTabs.vue` and show the run's tables on `RunPage.vue`**

`TableTabs` is generic over its tabs so that Task 9 can reuse it for a report's five tables. On `RunPage.vue` the tabs are the four run tables with `COLUMNS[table]`; a tab for a table that has not finished shows its progress line rather than an empty table.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit && npm run typecheck && npm run lint`
Expected: PASS, 9 new tests.

- [ ] **Step 6: Commit**

```bash
git add frontend
git commit -m "feat(frontend): browsable tables that hold a genome scale model"
```

---

### Task 9: The reports already in an archive

**Files:**
- Create: `frontend/scripts/report-types.mjs`, `frontend/src/types/frog.ts` (generated), `frontend/src/archive/reports.ts`, `frontend/src/stores/archive.ts`, `frontend/src/components/ReportList.vue`, `frontend/src/components/MetadataPanel.vue`
- Modify: `frontend/src/pages/ArchivePage.vue`, `frontend/package.json` (a `types` script and a `types:check` script)
- Test: `frontend/tests/unit/reports.test.ts`, `frontend/tests/unit/archive-store.test.ts`, `frontend/tests/unit/metadata-panel.test.ts`

**Interfaces:**
- Consumes: Task 4's `Archive`, `Entry`, `ArchiveError` and `masterModel`; Task 8's `DataTable` and `TableTabs`; Task 5's `ArchiveSource`.
- Produces:
  - `src/types/frog.ts`, generated by `json-schema-to-typescript` from `src/fbc_curation/resources/schema/frog-schema-version-1.json`, exporting `FrogReport` with `metadata`, `objectives`, `fva`, `reaction_deletions`, `gene_deletions`. Never hand edited.
  - From `src/archive/reports.ts`: `type ReportRef = { key: string; prefix: string; json: string }`, `findReports(entries: Entry[]): ReportRef[]`, `readReport(archive: Archive, ref: ReportRef): FrogReport`, `REPORT_COLUMNS: Record<"objectives" | "fva" | "reaction_deletions" | "gene_deletions", Column[]>`, with `Column` from `src/types/table.ts`.
  - `useArchiveStore()`: `source`, `entries`, `model: Entry | null`, `reports: ReportRef[]`, `open(source: ArchiveSource): Promise<void>`, `reason: string | null`.

A note on `findReports`: it locates a report by a member named `frog.json` and takes its directory as the prefix, with the last path segment as the key. That is a filename match, not an understanding of the format, and the manifest's `format` string is only ever displayed, never interpreted. When milestone 2's `fbc-core` can read a report from located bytes, the module decides what is a report and this function goes. Leave the comment saying so in the file.

- [ ] **Step 1: Write the failing tests**

```ts
// frontend/tests/unit/reports.test.ts   (real archives from the examples)
it("finds both reports in a FROG archive",
   /* frogs/e_coli_core_FROG.omex: keys are ["cobrapy", "fbc-core"] */);
it("takes the prefix from the json's directory", /* prefix is "./FROG/cobrapy/" */);
it("finds no report in an archive that holds none",
   /* models/e_coli_core.omex: findReports returns [] */);
it("reads a report's four tables",
   /* readReport: objectives 1, fva 95, reaction_deletions 95, gene_deletions 137 */);
it("reads a report's metadata",
   /* metadata.frog_id is a non-empty string, model_md5 is 32 hex characters,
      software is a non-empty array */);
it("reports a frog.json that is not json",
   /* a fixture archive with a broken frog.json: throws naming the location */);
it("names every column of the four report tables",
   /* for each table, the keys of the first row include every REPORT_COLUMNS key */);

// frontend/tests/unit/archive-store.test.ts
it("opens an archive and lists what is in it", /* entries, model, reports */);
it("records a reason when the archive is malformed",
   /* reason is the ArchiveError's sentence, and entries stay empty */);
it("opens an archive with no model and still lists its reports",
   /* model is null, reports is not empty, and reason says nothing can be run */);

// frontend/tests/unit/metadata-panel.test.ts
it("shows the software and their versions", /* ... */);
it("shows the solver and its version", /* ... */);
it("shows both model hashes", /* md5 and sha256 both on the page */);
it("shows the report's date and identifier", /* ... */);
it("says so when the solver version is missing", /* a report with no solver version:
   the panel says it is missing rather than showing an empty field */);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit -- reports archive-store metadata-panel`
Expected: FAIL, the modules do not resolve.

- [ ] **Step 3: Generate the report types**

`frontend/scripts/report-types.mjs` runs `json-schema-to-typescript` over
`src/fbc_curation/resources/schema/frog-schema-version-1.json` into
`frontend/src/types/frog.ts`, with a banner saying it is generated and must not be
edited, and a `--check` flag that exits non-zero when the committed file differs
from what the schema would produce. `npm run types` writes it, `npm run types:check`
verifies it.

- [ ] **Step 4: Implement `findReports`, `readReport` and `REPORT_COLUMNS` in `src/archive/reports.ts`**

`REPORT_COLUMNS` lists the columns of each of the four tables, taken from the
schema's row definitions: `objectives` carries `model`, `objective`, `status`,
`value`; `fva` carries `model`, `objective`, `reaction`, `flux`, `status`,
`minimum`, `maximum`, `fraction_optimum`; `reaction_deletions` carries `model`,
`objective`, `reaction`, `status`, `value`; `gene_deletions` carries `model`,
`objective`, `gene`, `status`, `value`.

- [ ] **Step 5: Implement the store and the archive page**

`stores/archive.ts` opens the source through the archive worker and holds what came
back. `ArchivePage.vue` shows the archive's name, its entries, which model is
master, and `ReportList.vue` for the reports; choosing one shows
`MetadataPanel.vue` and `TableTabs` over its four tables. When there is a master
model, a button starts a run on it. When there is none, the page says nothing can
be run and the reports are still browsable.

Beneath the report list, one line: that milestone 1 cannot add a report to the
archive yet, and why. Better a visitor reads that than finds a button missing.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit && npm run types:check && npm run typecheck && npm run lint`
Expected: PASS, 15 new tests.

- [ ] **Step 7: Commit**

```bash
git add frontend
git commit -m "feat(frontend): browse the FROG reports an archive already holds"
```

---

### Task 10: End to end

**Files:**
- Create: `frontend/playwright.config.ts`, `frontend/tests/e2e/entry.spec.ts`, `frontend/tests/e2e/run.spec.ts`, `frontend/tests/e2e/archive.spec.ts`
- Modify: `.github/workflows/main.yml`

**Interfaces:**
- Consumes: the built application, served by Vite's preview server, which `playwright.config.ts` starts as its `webServer`.
- Produces: nothing other tasks consume.

- [ ] **Step 1: Write the failing tests**

```ts
// frontend/tests/e2e/entry.spec.ts
test("an example loads and runs from a query parameter", /* ?example=e_coli_core:
   the four tables finish and the fva tab shows 95 rows */);
test("a cold load of a deep link renders", /* #/run with no source routes home */);
test("a url that is not https is refused", /* ?url=http://example.org/m.xml */);
test("a file that is neither a model nor an archive is refused with an explanation");

// frontend/tests/e2e/archive.spec.ts
test("an uploaded archive lists its reports",
   /* e_coli_core_FROG.omex: both keys are listed */);
test("a report's tables and metadata are browsable",
   /* choose cobrapy: the fva tab shows 95 rows, the metadata panel shows a solver */);
test("an archive with a model offers a run", /* e_coli_core.omex: the run completes */);
test("a file that is not an archive is refused with an explanation",
   /* upload the .xml renamed .omex: the message is about the file */);

// frontend/tests/e2e/run.spec.ts
test("the main thread stays responsive during a run", /* a requestAnimationFrame
   counter installed before the run advances by at least 30 while it is in flight */);
test("cancel stops the run and leaves the page usable",
   /* cancel mid-run: state cancelled, no table shown, and a second run then
      completes */);
test("the content security policy raises no violation",
   /* no securitypolicyviolation event and no console error during a full run and a
      full archive open, which is what would catch a wasm module the policy blocks */);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npx playwright install --with-deps chromium && npm run test:e2e`
Expected: FAIL, no `playwright.config.ts`.

- [ ] **Step 3: Write `playwright.config.ts`**

Chromium only. `webServer` runs `npm run build && npm run preview` against a fixed port, `reuseExistingServer` off in CI. `testDir` is `tests/e2e`. A generous per-test timeout, because a real wasm run of `e_coli_core` takes seconds; `iJR904` is not used here.

- [ ] **Step 4: Run the tests and fix what they find**

Run: `cd frontend && npm run test:e2e`
Expected: PASS, 11 tests. A failure here is a real defect in Tasks 1 to 9, not a test to loosen.

- [ ] **Step 5: Add the frontend to CI**

`.github/workflows/main.yml` gains a `frontend` job: Node 24, `npm ci`, `node scripts/copy-examples.mjs --check`, `npm run types:check`, `npm run lint`, `npm run typecheck`, `npm run test:unit`, then Chromium and `npm run test:e2e`.

- [ ] **Step 6: Commit**

```bash
git add frontend .github/workflows/main.yml
git commit -m "test(frontend): the page runs a model, reads an archive, and cancels"
```

---

### Task 11: The domain

**Files:**
- Modify: `.github/workflows/docs.yml`
- Test: `frontend/tests/unit/assemble-pages.test.ts` already covers `--domain`.

**Interfaces:**
- Consumes: Task 2's `assemble`.
- Produces: nothing.

This task waits on a change outside the repository. Do not start it until Matthias
confirms that `runfrog.de` resolves to GitHub Pages: adding a `CNAME` before the DNS
records exist can take the `github.io` address down as well.

- [ ] **Step 1: Confirm the DNS records are in place**

Ask, and wait for the answer. Do not infer it from anything.

- [ ] **Step 2: Pass the domain**

`docs.yml`'s assembly step gains `--domain runfrog.de`.

- [ ] **Step 3: Verify after the deploy**

Run: `curl -sI https://runfrog.de/ | head -3 && curl -sI https://runfrog.de/docs/ | head -3`
Expected: 200 for both, and a certificate for `runfrog.de`.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/docs.yml
git commit -m "feat: publish the site at runfrog.de"
```

---

## Deferred to milestone 2

Each line names the `matthiaskoenig/fbc-core` issue it waits on. These become a plan
of their own once those ship. None of the work had started when this plan was
written, which is why it is filed rather than assumed.

- **Adding a computed report to an archive, and the download.** Waits on fbc-core#5, for report assembly from fragments and for the report coming out as located, formatted bytes. The container half is already in place from Task 4.
- **The one line that a cobrapy report strengthens it.** Ships with the download.
- **Comparing two reports.** Waits on fbc-core#6. Both reports are already readable from Task 9, so this is the comparison call and its view.
- **Sharded runs and fine grained progress.** Waits on fbc-core#7, for the parsed model handle and for the identifiers to shard over.
- **The pre-run model summary**, with the counts and whether the document carries fbc at all. Waits on fbc-core#7.
- **The report view for a run's own output**, with its metadata tab. Waits on fbc-core#5; until then a run shows tables rather than a report.
- **`findReports` by format rather than by filename.** Waits on fbc-core#5, after which the module decides what is a report.
- **The local Python handoff panel.** Waits on fbc-core#8, and on the final spelling of `runfrog`.
- **The parity test** against the example archives, in the scope the spec fixes. Waits on fbc-core#5.
