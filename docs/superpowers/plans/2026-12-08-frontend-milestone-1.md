# FROG Website, Milestone 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static Vue site that takes an SBML fbc model by URL, upload or example, computes the four FROG tables in web workers with honest progress and a working cancel, and shows them as browsable tables, published alongside the Zensical documentation on GitHub Pages.

**Architecture:** A Vite-built Vue 3 single page application in `frontend/`, with hash routing so a static host needs no rewrite rules. All analysis happens in web workers, each holding its own instance of the `fbc-core` WebAssembly module; a pool schedules the four table requests across them and reports progress per table. One file, `src/engine/engine.ts`, calls the module, enforced by an ESLint rule. The page serialises nothing, compares nothing, parses no SBML, and knows nothing about COMBINE archives.

**Tech Stack:** Vue 3 (composition API, SFC), Vite, TypeScript, `vue-router` with hash history, Pinia, Tailwind 4, Vitest, Playwright, `fbc-core` from npm.

**Spec:** `docs/superpowers/specs/2026-12-08-frontend-wasm-vue-design.md`

## Scope

This plan is the spec's first milestone: everything buildable against the published
`fbc-core@0.1.1`. A bare SBML document in, four FROG tables out, in the browser,
with the publishing pipeline that puts it on GitHub Pages.

**No archive features are in this milestone, and that is deliberate.** Approach B in
the spec puts the one archive route in `fbc-core-omex`, over `pymetadata-core`'s
Rust crate, reached identically from Rust, Python and the browser. The page could
instead reach `pymetadata-core`'s npm package today and read archives within the
week, which is what the rejected approach D would have done; it does not, because
then the code that decides an archive's layout would exist once in Rust, once in
Python and once in TypeScript. An `.omex` upload is refused in this milestone with a
sentence saying archives are not supported yet.

The work the second milestone waits on is filed in `matthiaskoenig/fbc-core`:
[#5](https://github.com/matthiaskoenig/fbc-core/issues/5) the report, its metadata
and its serialisation; [#6](https://github.com/matthiaskoenig/fbc-core/issues/6) the
comparison; [#7](https://github.com/matthiaskoenig/fbc-core/issues/7) the parsed
model handle and a description of a loaded model;
[#8](https://github.com/matthiaskoenig/fbc-core/issues/8) a core count flag on the
command line; [#9](https://github.com/matthiaskoenig/fbc-core/issues/9)
`fbc-core-omex`, the one archive route. None of it had started when this plan was
written, which is why it is filed rather than assumed. The second milestone gets its
own plan once those ship; writing TDD steps against signatures nobody has agreed to
would be fiction. The deferred list at the end names the issue each line waits on.

Milestone 1 does not touch `src/`. The Python slimming belongs to the `fbc-core`
backend branch, per the spec's non-goals.

## Global Constraints

- Everything new lives under `frontend/`, except `.github/workflows/docs.yml`, `.github/workflows/main.yml` and `zensical.toml`.
- Node `>=24`. The repository's toolchain is Node 24.21.0, npm 12.1.0.
- `fbc-core` from npm, floor `>=0.1.1`. It is the only WebAssembly module the page loads.
- Only `src/engine/engine.ts` may import `fbc-core`, enforced by an ESLint `no-restricted-imports` rule over the rest of `src/`.
- No dependency on `pymetadata-core` or on any zip or XML library. The page has no archive code in this milestone and none later: archives arrive through `fbc-core`.
- No runtime dependency that touches the FROG format. The page does not serialise, compare, or reformat a number.
- No analysis on the main thread, ever, not even for a small model.
- Vite `base: "./"`, so the build does not depend on the prefix it is served under.
- `vue-router` uses `createWebHashHistory()`. `?url=` and `?example=` sit before the `#`.
- Content security policy is a `<meta http-equiv="Content-Security-Policy">` element in `index.html`, with exactly these directives: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https:; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`.
- Published layout: the application at the root, Zensical's output under `docs/`, plus `.nojekyll`.
- Zensical `site_url` becomes `https://runfrog.de/docs/`.
- No em dash character in any source file, comment, commit message or user-visible string. Use a plain dash.
- Milestone 1 assembles no report and offers no download. The word for what a run produces is "tables", never "report".

## Review Focus

Five failure modes the spec implies that no task's happy path exercises, most likely to bite first.

1. **A model with no fbc package, or no objective.** The module refuses it; the page must say what is wrong rather than show four empty tables. Test in Task 3.
2. **`?url=` to a host that does not allow cross-origin reads.** The page must say the host has to permit it; `Failed to fetch` tells the visitor nothing. Test in Task 4.
3. **`?url=` that answers 200 with an HTML error page.** Must be refused as not a model, naming what arrived. Test in Task 4.
4. **A worker that dies under memory pressure.** The run fails with a reason naming the worker, and is not retried into a slow loop. Test in Task 5.
5. **An infeasible or unbounded objective.** The solver's own word reaches the table, and the numeric cells are empty rather than zero. Tests in Task 3 and Task 7.

---

## File Structure

```
frontend/
  package.json                     scripts, deps, engines
  vite.config.ts                   base "./", vue + tailwind plugins
  vitest.config.ts                 jsdom for component tests, node for the rest
  playwright.config.ts
  tsconfig.json, tsconfig.app.json, tsconfig.node.json
  eslint.config.js                 including the fbc-core import restriction
  index.html                       the CSP meta lives here
  scripts/
    copy-examples.mjs              the three SBML examples into public/, with an index
    assemble-pages.mjs             frontend/dist + site/ into one pages/ directory
  public/examples/                 generated, git-ignored
  src/
    main.ts, App.vue, router.ts    the shell
    theme.ts                       light/dark, read and written by the settings store
    types/table.ts                 Column, shared by whatever has columns
    engine/engine.ts               the only importer of fbc-core
    engine/worker.ts               one worker: holds an engine, answers task messages
    engine/pool.ts                 scheduling, events, cancel
    engine/plan.ts                 which tasks a run consists of
    model/source.ts                ModelSource, and reading the query string
    model/load.ts                  the three doors
    stores/run.ts                  run state and progress
    stores/settings.ts             worker count and theme, persisted
    pages/HomePage.vue             the three doors
    pages/RunPage.vue              progress, then the tables
    components/DropZone.vue, UrlField.vue, ExampleList.vue
    components/RunProgress.vue
    components/DataTable.vue       virtualised rows, filter, sort
    components/TableTabs.vue
  tests/
    unit/*.test.ts
    e2e/*.spec.ts
```

The module boundary is one file. The concurrency is one file. Each store is the
state several views share. Files that change together live together: the three
doors in `model/`, the engine with its worker and pool.

---

### Task 1: Scaffold, shell and policy

**Files:**
- Create: `frontend/package.json`, `frontend/vite.config.ts`, `frontend/vitest.config.ts`, `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json`, `frontend/eslint.config.js`, `frontend/.gitignore`, `frontend/index.html`, `frontend/src/main.ts`, `frontend/src/App.vue`, `frontend/src/router.ts`, `frontend/src/theme.ts`, `frontend/src/pages/HomePage.vue`, `frontend/src/pages/RunPage.vue`
- Test: `frontend/tests/unit/shell.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `router` from `src/router.ts`, with named routes `home` at `/` and `run` at `/run`. `applyTheme(theme: "light" | "dark" | "system"): void` in `src/theme.ts`.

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
  it.each([["home", "#/"], ["run", "#/run"]])("resolves %s", (name, href) =>
    expect(router.resolve({ name }).href).toBe(href));
  it("sends an unknown path home", () =>
    expect(router.resolve("/nothing/here").name).toBe("home"));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit`
Expected: FAIL, the module `../../src/router` cannot be resolved.

- [ ] **Step 3: Create the project**

`npm init` by hand rather than a generator, so nothing unused arrives. Dependencies: `vue`, `vue-router`, `pinia`, `fbc-core`. Dev dependencies: `vite`, `@vitejs/plugin-vue`, `typescript`, `vue-tsc`, `vitest`, `@vue/test-utils`, `jsdom`, `tailwindcss`, `@tailwindcss/vite`, `eslint`, `typescript-eslint`, `eslint-plugin-vue`, `prettier`, `eslint-config-prettier`, `@types/node`, `@playwright/test`.

Scripts: `dev`, `build` (`vue-tsc --noEmit -p tsconfig.app.json && vite build`), `typecheck`, `lint`, `format`, `test:unit`, `test:e2e`.

`engines.node` is `>=24`. `vite.config.ts` sets `base: "./"` and registers the Vue and Tailwind plugins. `frontend/.gitignore` covers `node_modules`, `dist`, `public/examples`, `test-results`.

`eslint.config.js` carries the `no-restricted-imports` rule from Global Constraints, with an `ignores` for `src/engine/engine.ts`. Add it now, before there is anything to restrict, so no later task can quietly reach past the boundary.

- [ ] **Step 4: Write `index.html` with the policy meta**

The directive string is fixed in Global Constraints. Copy it verbatim; do not reorder or reword it.

- [ ] **Step 5: Write the shell**

`src/router.ts` exports `router`, built with `createRouter({ history: createWebHashHistory(), routes })`, routes `home` at `/` and `run` at `/run`, and a catch-all redirecting to `home`. `src/main.ts` creates the app, installs Pinia and the router, applies the theme, and mounts. `App.vue` is a header with the site name and a `<RouterView />`. The two pages are placeholders with a heading each.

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
it("copies the wasm module", /* out/assets/fbc_core.wasm exists */);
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

`.github/workflows/docs.yml` gains a Node 24 setup step, `npm ci` and `npm run build` in `frontend`, and replaces the `upload-pages-artifact` path with a step running `node frontend/scripts/assemble-pages.mjs --app frontend/dist --docs site --out pages`, uploading `pages`. Do not pass `--domain` yet; that is Task 9, which waits on DNS. Pin any new action to a tag that exists, as the repository's other workflows do.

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
- Consumes: the `fbc-core` npm package, whose `load(source)` instantiates the module and returns an object with `fba`, `fva`, `reactionDeletion`, `geneDeletion` and `frog`. Note that `fbc-core`'s `load` instantiates the *module*; it is not the parsed-model handle fbc-core#7 asks for, which does not exist yet.
- Produces:
  - `type TableName = "objective" | "fva" | "reactionDeletion" | "geneDeletion"`
  - `type Cell = string | number | null`
  - `type Row = Record<string, Cell>`
  - `type Engine = { run(table: TableName, modelText: string): Promise<Row[]> }`
  - From `src/types/table.ts`, created here: `type Column = { key: string; label: string; numeric: boolean }`. It lives there rather than in `engine.ts` because the second milestone's report tables are the same kind of thing.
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

### Task 4: Getting a model in

**Files:**
- Create: `frontend/src/model/source.ts`, `frontend/src/model/load.ts`, `frontend/scripts/copy-examples.mjs`, `frontend/src/components/DropZone.vue`, `frontend/src/components/UrlField.vue`, `frontend/src/components/ExampleList.vue`
- Modify: `frontend/src/pages/HomePage.vue`, `frontend/package.json` (an `examples` script, and `predev` and `prebuild` running it)
- Test: `frontend/tests/unit/source.test.ts`, `frontend/tests/unit/load.test.ts`

**Interfaces:**
- Consumes: Task 1's router.
- Produces, from `src/model/source.ts`:
  - `type ModelSource = { text: string; filename: string; origin: "upload" | "url" | "example" }`
  - `type QueryEntry = { kind: "url"; url: string } | { kind: "example"; id: string } | null`
  - `entryFromQuery(search: string): QueryEntry`
  - `class SourceError extends Error`
  - From `src/model/load.ts`: `loadFromUrl(url: string): Promise<ModelSource>`, `loadFromFile(file: File): Promise<ModelSource>`, `loadExample(id: string): Promise<ModelSource>`, `EXAMPLES: { id: string; name: string; filename: string; bytes: number }[]`.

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
it("accepts an sbml body", /* resolves with text, filename "m.xml", origin "url" */);
it("takes the filename from the url path",
   /* ".../models/iJR904.xml" gives "iJR904.xml" */);
it("accepts an .xml upload", /* origin "upload", filename from the File */);
it("accepts an .sbml upload", /* ... */);
it("refuses an .omex upload", /* the message says archives are not supported yet, in
   its own words rather than by naming an issue number */);
it("refuses a .zip upload the same way", /* ... */);
it("refuses a file that is not xml at all", /* message says what arrived */);
it("lists three examples", () => expect(EXAMPLES.map(e => e.id)).toEqual(
  ["e_coli_core", "e_coli_core_no_genes", "iJR904"]));
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npm run test:unit -- source load`
Expected: FAIL, neither module resolves.

- [ ] **Step 3: Write `frontend/scripts/copy-examples.mjs`**

Copies `src/fbc_curation/resources/examples/models/{e_coli_core,e_coli_core_no_genes,iJR904}.xml` into `frontend/public/examples/` and writes `frontend/public/examples/index.json`, an array of `{ id, name, filename, bytes }`. A `--check` flag exits non-zero when the copies are missing or differ, so CI catches a stale build. `EXAMPLES` in `load.ts` imports that JSON.

Only the three plain SBML files. The `.omex` examples wait for fbc-core#9 with everything else about archives.

- [ ] **Step 4: Implement `entryFromQuery` in `src/model/source.ts` and the three loaders in `src/model/load.ts`**

`URLSearchParams` for the query. In `loadFromUrl`, check the protocol before fetching, and catch the `TypeError` a blocked cross-origin fetch produces to replace its message; a body is rejected unless it looks like XML, which is a check on the first non-whitespace characters and not a parse. Every rejection is a `SourceError` whose message says what arrived or what the policy is.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit -- source load`
Expected: PASS, 17 tests.

- [ ] **Step 6: Build the home page**

`UrlField.vue` is a text field and a button. `DropZone.vue` accepts a drop and a file picker over `.xml,.sbml,.omex,.zip`, so that an archive is refused with the explanatory message rather than silently ignored. `ExampleList.vue` lists `EXAMPLES` with their sizes. `HomePage.vue` holds the three, acts on `entryFromQuery(window.location.search)` when it mounts, shows a `SourceError`'s message in place, and on success routes to `run`.

- [ ] **Step 7: Run the whole suite**

Run: `cd frontend && npm run test:unit && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add frontend
git commit -m "feat(frontend): a model by url, by upload or from the examples"
```

---

### Task 5: The worker and the pool

**Files:**
- Create: `frontend/src/engine/worker.ts`, `frontend/src/engine/pool.ts`, `frontend/src/engine/plan.ts`
- Test: `frontend/tests/unit/pool.test.ts`, `frontend/tests/unit/plan.test.ts`

**Interfaces:**
- Consumes: Task 3's `createEngine`, `TableName`, `Row`, `EngineError`.
- Produces:
  - From `src/engine/plan.ts`: `type RunTask = { id: string; table: TableName }`, `planFor(): RunTask[]` returning one task per table in the order `objective`, `fva`, `reactionDeletion`, `geneDeletion`. In milestone 1 each task's `id` is its table's name, so the pool's result map is keyed by table and Task 7 can index it directly. The `id` stays a separate field because milestone 2's shards will need many ids per table.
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

### Task 6: The run, its progress and the settings

**Files:**
- Create: `frontend/src/stores/run.ts`, `frontend/src/stores/settings.ts`, `frontend/src/components/RunProgress.vue`
- Modify: `frontend/src/pages/RunPage.vue`, `frontend/src/main.ts` (apply the stored theme)
- Test: `frontend/tests/unit/run-store.test.ts`, `frontend/tests/unit/settings-store.test.ts`, `frontend/tests/unit/run-progress.test.ts`

**Interfaces:**
- Consumes: Task 4's `ModelSource`, Task 3's `TableName` and `Row`, Task 5's `createPool`, `planFor`, `PoolEvent`, `CancelledError`.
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

### Task 7: Browsing the tables

**Files:**
- Create: `frontend/src/components/DataTable.vue`, `frontend/src/components/TableTabs.vue`
- Modify: `frontend/src/pages/RunPage.vue`
- Test: `frontend/tests/unit/data-table.test.ts`

**Interfaces:**
- Consumes: Task 3's `Row` and `COLUMNS`, `Column` from `src/types/table.ts`, Task 6's `useRunStore`.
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

`TableTabs` is generic over its tabs, so the second milestone's report tables reuse it unchanged. On `RunPage.vue` the tabs are the four run tables with `COLUMNS[table]`; a tab for a table that has not finished shows its progress line rather than an empty table.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd frontend && npm run test:unit && npm run typecheck && npm run lint`
Expected: PASS, 9 new tests.

- [ ] **Step 6: Commit**

```bash
git add frontend
git commit -m "feat(frontend): browsable tables that hold a genome scale model"
```

---

### Task 8: End to end

**Files:**
- Create: `frontend/playwright.config.ts`, `frontend/tests/e2e/entry.spec.ts`, `frontend/tests/e2e/run.spec.ts`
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
test("an archive upload is refused with an explanation",
   /* set an .omex file: the message says archives are not supported yet */);
test("a file that is not a model is refused with an explanation");

// frontend/tests/e2e/run.spec.ts
test("the main thread stays responsive during a run", /* a requestAnimationFrame
   counter installed before the run advances by at least 30 while it is in flight */);
test("cancel stops the run and leaves the page usable",
   /* cancel mid-run: state cancelled, no table shown, and a second run then
      completes */);
test("the content security policy raises no violation",
   /* no securitypolicyviolation event and no console error during a full run, which
      is what would catch a wasm module the policy blocks */);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd frontend && npx playwright install --with-deps chromium && npm run test:e2e`
Expected: FAIL, no `playwright.config.ts`.

- [ ] **Step 3: Write `playwright.config.ts`**

Chromium only. `webServer` runs `npm run build && npm run preview` against a fixed port, `reuseExistingServer` off in CI. `testDir` is `tests/e2e`. A generous per-test timeout, because a real wasm run of `e_coli_core` takes seconds; `iJR904` is not used here.

- [ ] **Step 4: Run the tests and fix what they find**

Run: `cd frontend && npm run test:e2e`
Expected: PASS, 8 tests. A failure here is a real defect in Tasks 1 to 7, not a test to loosen.

- [ ] **Step 5: Add the frontend to CI**

`.github/workflows/main.yml` gains a `frontend` job: Node 24, `npm ci`, `node scripts/copy-examples.mjs --check`, `npm run lint`, `npm run typecheck`, `npm run test:unit`, then Chromium and `npm run test:e2e`.

- [ ] **Step 6: Commit**

```bash
git add frontend .github/workflows/main.yml
git commit -m "test(frontend): the page runs a model, stays responsive, and cancels"
```

---

### Task 9: The domain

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

- **Opening a COMBINE archive, and pulling the model out of it.** Waits on fbc-core#9. This is also what lets `.omex` stop being refused.
- **Browsing the FROG reports an archive already holds**, with their metadata. Waits on fbc-core#9 for reading them and on fbc-core#5 for the report type. The report tables reuse `TableTabs` and `DataTable` from Task 7 unchanged.
- **Comparing two reports.** Waits on fbc-core#6, and on fbc-core#9 to get them out of an archive. The verdict names the differing rows, which the page shows first.
- **Adding a computed report to an archive, and the download.** Waits on fbc-core#5 for assembly from fragments and on fbc-core#9 for the archive. Which archive is added to, and what happens to a report already under the same key, are the module's decisions, not the page's.
- **The one line that a cobrapy report strengthens it.** Ships with the download.
- **Sharded runs and fine grained progress.** Waits on fbc-core#7, for the parsed model handle and for the identifiers to shard over. `planFor()` grows many tasks per table; the pool itself does not change.
- **The pre-run model summary**, with the counts and whether the document carries fbc at all. Waits on fbc-core#7.
- **The report view for a run's own output**, with its metadata tab. Waits on fbc-core#5; until then a run shows tables rather than a report.
- **Report types generated from the FROG JSON schema.** Waits on fbc-core#5, which decides whether the schema moves into that repository. Nothing in milestone 1 reads a report, so generating them now would produce types with no consumer.
- **The local Python handoff panel.** Waits on fbc-core#8, and on the final spelling of `runfrog`.
- **The parity test** against the example archives, in the scope the spec fixes. Waits on fbc-core#5 and fbc-core#9.
