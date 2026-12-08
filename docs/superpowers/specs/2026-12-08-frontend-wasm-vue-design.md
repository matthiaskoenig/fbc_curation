# A FROG website with nothing behind it

**Status:** draft for review. Nothing in it is built yet.

**Date:** 2026-12-08

**Closes:** matthiaskoenig/fbc_curation#111

## Intent

runfrog.de used to be a Vue 2 page talking to a FastAPI service, which handed work
to celery, which ran cobrapy on a server, behind nginx, in Docker. All of that was
deleted in October 2025 (commit `0a45261`) because it was a security liability and
an operational one: a public endpoint that accepts a model file and runs an
optimisation on it is a denial-of-service target, and keeping the certificates,
the queue and the images alive was work that produced no science.

What replaced it is nothing. There is no FROG website today.

This design brings the website back as a static page on GitHub Pages, with the
whole analysis running in the visitor's browser. No endpoint accepts a model, so
there is nothing to attack and nothing to operate. The engine is `fbc-core`
compiled to WebAssembly, which already computes all four FROG tables and already
agrees with cobrapy on every example model in this repository.

The page is a thin layer over that module, in the same sense that the Python
package is becoming a thin layer over the same Rust code. The FROG format lives in
one place, in Rust, and both the page and the Python package read and write it by
calling that one implementation. The page itself knows about layout, progress and
navigation, and nothing about tolerances, column orders or manifest entries.

cobrapy cannot run in a browser. That is not a gap to be filled but the reason the
Python package continues to exist: it is the independent second opinion, and it is
reached from a console, not from the page.

## Why now

`fbc-core` computes the four FROG tables in Rust, agrees with cobrapy on the
example models, and already ships as a WebAssembly module with a JavaScript
wrapper and an npm package. A genome scale model's report went from 1347 s to
146 s, which is what turns the browser from a demonstration into a plausible host.

`pymetadata-core` reads and writes COMBINE archives from a pure Rust crate, so
archive handling can go into the same module rather than into the page.

The companion design, `2026-12-08-rust-first-frog-design.md`, moves the report
record, the TSV and JSON serialisation, the archive and the comparison into Rust.
That work is this page's entire supply of FROG knowledge. The page is designed
against it and waits for it.

`fbc_curation` has dropped cameo and the server, so there is one Python backend
left to slim rather than three things to untangle.

## Goals

- A static Vue site on GitHub Pages that produces a complete FROG report from a
  model, with no network call after the page and the module have loaded.
- A model reaches the page three ways: a URL in a query parameter, a file the
  visitor uploads or drops, or a bundled example.
- A COMBINE archive the visitor uploads is opened in the page: the model comes
  out, and so does every FROG report already inside it.
- Reports in an archive are browsable, table by table, row by row, with filtering
  and sorting over tables of tens of thousands of rows.
- Any two reports in the page can be compared with the FROG specification's
  tolerances, and the verdict comes from Rust, not from the page.
- A run reports honest progress: what is being computed, how much is done, how
  long it has taken, how long it is likely to take, and a cancel that works.
- Parallelism across web workers, with the number of workers under the visitor's
  control.
- When a run looks too long for a browser, the page offers the local Python path
  instead, with the exact command, a core count the visitor picks, and an
  explanation of what the local run adds.
- A report the page computed is added to the archive it came from, under the
  `fbc-core` key, alongside any report already there, and the archive is offered
  for download. It is a complete FROG report, and the page says in one line that a
  second independent report from cobrapy strengthens it and how to add one. When
  the model arrived as a bare SBML document, a new archive is made for it.
- Reading and writing that archive goes through the same route as the command line
  and Python use, so the three hosts cannot disagree about an archive's layout.
- The site is published at `runfrog.de`, with the Zensical documentation under
  `/docs/`.

## Non-goals

- Any server, endpoint, queue, container or certificate. There is no backend.
- Running cobrapy in the browser. It cannot be done and the page does not pretend.
- Accounts, stored models, or any persistence beyond the visitor's own settings.
- Writing SBML, or editing a model in the page.
- Replacing the Zensical documentation. The docs stay, under their own path.
- Astro. Issue #111 floated it; the decision below is Vue 3, for the reason given
  there.
- A general COMBINE archive editor. The page opens archives and writes FROG ones.
- Slimming the Python package. It is wanted, and it belongs to the `fbc-core`
  backend branch, which already has `frog.py` and `compare.py` open as bindings
  and takes `worker.py` and `runfrog.py` with them. This branch is the frontend
  and the publishing, and it does not touch `src/`. What the Python side is
  becoming still matters here, because the page hands visitors a command that has
  to exist, so it is described below as context rather than as work.

## Anti-goals

These would make the work a failure even if every goal above were met.

- **The page learning the FROG format.** A tolerance, a column order, a number
  format or a manifest entry written in TypeScript means there are two
  implementations again, and the page and the command line can then disagree about
  a format while both being right about the numbers. That is the worst failure
  mode for a reproducibility tool. The page serialises nothing and compares
  nothing: it asks the module.
- **A progress bar that lies.** An indeterminate spinner over a ten minute run, a
  bar that jumps to 90% and waits, or a percentage not backed by finished work.
  The visitor's decision to wait or to switch to a local run depends on this
  number being real.
- **A page that freezes.** No analysis on the main thread, ever, not even for a
  small model. A frozen tab is indistinguishable from a crashed one.
- **More than one route to an archive.** A FROG archive is read and written in one
  place, and Rust, Python and the browser all reach that place. A second zip
  implementation, a location or a format URI spelled out in TypeScript, or carrying
  code that assembles an archive host by host, all mean a decision is being made
  more than once. The reason approach B was chosen over A and D.
- **A second runner in Python.** If the Python package grows its own orchestration
  again, with its own progress and its own parallel pool, the queue has been
  rebuilt under another name.

## Constraints

- **GitHub Pages sets no headers.** No `Cross-Origin-Opener-Policy` and no
  `Cross-Origin-Embedder-Policy`, therefore no `SharedArrayBuffer`, therefore no
  WebAssembly threads. The content security policy is a `<meta>` element, not a
  header. Parallelism is separate workers with separate module instances, and
  nothing else is available.
- **The module is `wasm32-unknown-unknown`, single threaded.** Confirmed in
  `fbc-core/crates/wasm/Cargo.toml` and `js/build.mjs`. One instance uses one
  core.
- **There is no POST.** A static host accepts nothing. The only input paths are a
  query parameter, a file the visitor chooses, and a bundled example.
- **The module has no ambient inputs.** No clock, no filesystem, no network, by
  the companion design's own anti-goal. The report's date and the model's filename
  are parameters the page supplies. The archive comes back as bytes.
- **Byte compatibility with published archives.** The page's archive must be what
  the Python package writes today. That is tested, not assumed.
- **Browser memory.** Each worker holds its own parsed model. Eight workers over a
  large model is eight copies. There is a real ceiling and the page has to behave
  at it rather than crash.
- **Everything the page needs must be reachable from a module.** Where it is not,
  this document names a contract item for `fbc-core` rather than working around it
  in TypeScript.
- **One WebAssembly module in the page.** `fbc-core`, reached only through
  workers. The archive route is inside it, over `pymetadata-core`'s Rust crate, so
  the page has no second module and no archive knowledge.

## Approaches

The question was who owns COMBINE archives, and by what route each host reaches
them.

### A. Two modules in the page, split by read and write

`pymetadata-core`'s module reads the uploaded archive. `fbc-core`'s module writes
the output archive through an archive crate of its own.

Rejected. Two implementations of the same format in one page, one reading and one
writing, which is the drift this design exists to prevent. The page also holds glue
deciding which module handles what, so it is not the thin layer it is meant to be.

### B. One archive route, `fbc-core-omex` over the `pymetadata-core` crate

`fbc-core-omex` is a thin wrapper over `pymetadata-core`'s `core` crate rather than
its own zip and manifest code. It takes a model and a set of reports and gives
archive bytes; it takes archive bytes and gives a model and the reports in it.
`fbc-core`'s ABI exposes both, so the Rust command line calls it directly, Python
reaches it through the pyo3 binding, and the page reaches it through the wasm
module. One route, three hosts.

Feasibility was checked: `pymetadata-core/crates/core` depends only on `crc32fast`,
`flate2` with `zlib-rs`, `roxmltree`, `serde` and `thiserror`. All pure Rust, no C,
so it meets `fbc-core`'s wasm constraint as it stands. Neither repository publishes
library crates to crates.io yet, so the dependency is a path or git dependency for
now and the publishing order is a future concern for both equally.

What it costs: `fbc-core` depends on another of our repositories, so a
`pymetadata-core` release becomes an `fbc-core` bump. That is how our libraries
already relate to each other. And every archive feature in the page waits on this
crate existing.

What it buys: one zip implementation, one format implementation, and one archive
route. Every decision about how a FROG archive is laid out, which entry is master,
what happens to a report already under the same key, is made once in Rust rather
than once per host. The page loads one module.

### C. Archives in TypeScript

A JavaScript zip library and a hand written manifest parser in the page.

Rejected. A third implementation of the format, in the one language where it cannot
be shared with anything else, and a direct contradiction of the thin layer.

### D. Split the container from the format

`pymetadata-core` owns the zip and the manifest in every host. `fbc-core` owns the
FROG format and never learns what an archive is: it hands a report back as the
files it consists of, with their locations and format URIs, and each host carries
those into `pymetadata-core` itself.

Considered and rejected, after briefly being chosen. The attraction was that the
page could open archives immediately, because `pymetadata-core` is already
published while `fbc-core-omex` is not written.

What sank it: there is no single route to an archive. The carrying code, which
decides where the model goes, which entry is master, and what happens to a report
already under the same key, gets written once in the Rust command line, once in
Python and once in TypeScript. Those are small pieces of code and real decisions,
and three copies of a decision drift exactly the way two report models drifted.
"Buildable sooner" is a development cost, and this project does not trade
architecture for it.

**Chosen: B.** It is the only approach where the archive has one route, reached the
same way from Rust, Python and the browser, over one zip implementation and one
format implementation. The price is that the page's archive features wait for
`fbc-core-omex`, which is scheduled rather than assumed.

A second decision, settled in the same conversation: Vue 3 rather than Astro.
Issue #111 suggested Astro, but this is one application, not a content site with
islands. `sbml4humans` is the same kind of artifact, built on Vue 3, Vite, Pinia,
`vue-router`, Tailwind and TypeScript, with a wasm core as an npm dependency,
Vitest and Playwright. Reusing that stack means its patterns for query parameter
entry, worker handling and Pages deployment transfer directly. Astro's advantage
is shipping less JavaScript on content pages, and this site's pages are all
application.

## The shape of the work

### What the module offers today, and the order of the work

`fbc-core` is on npm at `0.1.1`. It answers five requests - `fba`, `fva`,
`reaction_deletion`, `gene_deletion` and `frog` - each taking the document text
and a subset of reaction or gene identifiers, and it returns rows. It has no
parsed model handle, no report record, no serialisation and no comparison. Those
are the contract items below, and none of that work has started: the repository has
no branch for it.

`pymetadata-core`'s Rust crate is what `fbc-core-omex` will be built on, so the
archive capability arrives inside `fbc-core` rather than beside it. Its API is
complete for the purpose: lazy reads, members that did not change copied rather
than recompressed, and one runtime per archive. The npm package exists too, at
`0.5.0`, and the page does not use it: a second module in the page would be
approach A.

Work is therefore in two milestones, and the second waits on `fbc-core`.

The first milestone is buildable today: the shell, routing, the three doors a bare
SBML model comes in by, and a run at whole-table granularity. Four calls,
one per table, with the subsets left absent so each covers everything. The four are
independent, so they go to four workers and the progress has four real steps. No
report is assembled, nothing is serialised, nothing is compared and nothing is
downloadable, so the page still learns no format. It is coarse and honest, and it
is a working FROG page.

One detail of the current ABI shapes the first milestone. The `frog` request returns
rows in the FROG format's own field names, but the four individual requests return
reduced rows: `fva` omits `model`, `objective` and `fraction_optimum`, the deletion
requests name their subject `id` rather than `reaction` or `gene` and omit `model`
and `objective`, and `fba` returns `objective_id`, `status`, `value` and a
positional `fluxes` array with no identifiers to label it by. The first milestone
therefore displays what those requests return and calls them tables, which it is,
rather than a FROG report, which it is not. It does not enrich the rows: filling in
the missing columns would be the page learning the format.

In the second milestone the fragments go straight back to the module to be
assembled, and the page displays the assembled report. So the fragments' shape
never has to concern the page, and the module is free to keep the reduced shapes
it has.

The second milestone is everything that needs the contract items: sharding and real
parallelism, honest fine grained progress, the assembled report with its metadata,
every archive feature, and the comparison.

Every archive feature is in the second milestone, including opening one and browsing
what is already inside it. That is the price of approach B and it is worth naming,
because it is the one thing approach D would have bought. The page could reach
`pymetadata-core` on npm today and read archives within the week; it does not,
because then an archive would be assembled one way in the page and another way in
Rust and a third way in Python. The page waits for the one route instead.

Until then an `.omex` upload is refused with a sentence saying archives are not
supported yet, which is better than a page that opens them and cannot write them
back.

The typed wrapper over the module is upstream property. The page consumes
`fbc-core`'s own `fbc-core.mjs`, and any `.d.ts` belongs in that package rather
than in this repository, so that one wrapper serves every consumer.

### Where it lives

A `frontend/` directory in this repository, as in `sbml4humans`. Vite builds to
`frontend/dist`. The directory is self contained: its own `package.json`,
`tsconfig`, lint and test configuration.

### The stack

Vue 3 with the composition API and single file components. Vite. TypeScript.
`vue-router`. Pinia for the run's state, which several views read. Tailwind for
styling. Vitest for unit tests, Playwright for end to end tests. Two runtime
dependencies that matter: the `fbc-core` npm package, and nothing else that
touches the FROG format.

Report types in TypeScript are generated from the FROG JSON schema, not written by
hand, so that the page cannot drift from the format even in its type definitions.
The schema is `src/fbc_curation/resources/schema/frog-schema-version-1.json` and it
already covers everything the page reads: `metadata`, `objectives`, `fva`,
`reaction_deletions` and `gene_deletions`, with the row types under `$defs`.
`sbml4humans` generates its types with `json-schema-to-typescript` and the same
approach applies here. If the schema moves into `fbc-core` as part of the companion
work, the generator's input path moves with it and nothing else changes.

### Getting a model in

Three doors, all of them inert until the visitor acts.

`?url=<encoded>` fetches a model or an archive from a URL. This is the only
network egress the page has after loading, and it is visitor initiated. It is
subject to the remote host's CORS policy, which the page cannot change, so the
failure has to be explained rather than shown as a generic error.

Upload, by file picker or drag and drop, for `.xml`, `.sbml`, `.omex` and `.zip`.
Nothing leaves the browser.

`?example=<id>`, and a visible list, for the example models already in
`src/fbc_curation/resources/examples`. These are copied into the build so they are
served from the same origin.

A short textual summary of what arrived, before anything is computed: an SBML
document or an archive, which model is master, how many reactions, metabolites,
genes and objectives, and whether the model carries fbc information at all. A
model with no fbc package cannot be FROGged and the page says so immediately
rather than after a run.

### Opening an archive, and what is already in it

Archives are read through the module, in a worker. The page asks for the model and
for the reports the archive holds, and the module decides what counts as a report;
the page never matches a filename or reads a manifest itself.

The layout is the one `worker.py` writes today: `./FROG/<key>/` holding
`frog.json`, `metadata.tsv`, `01_objective.tsv`, `02_fva.tsv`,
`03_gene_deletion.tsv` and `04_reaction_deletion.tsv`, where `<key>` is the
curator that produced it, `cobrapy` or `fbc-core`. An archive that has been
through the current pipeline therefore holds two reports, which is exactly the
pair worth comparing.

The page reads `frog.json` for each report it finds. The TSV files are offered for
download but are not the page's source of truth, because the JSON is.

`frog.json` carries the table rows inline rather than pointing at the TSV files, so
reading a report means parsing one document that for a genome scale model holds a
few thousand rows across the four tables and runs to single digit megabytes. That
is parsed in a worker and handed over as rows, never on the main thread, because
the no-freeze rule has no exceptions. Sorting and filtering happen in the page over
those rows, which is display rather than format knowledge: no number is reformatted
and no value is compared against another report's.

An archive with one report, three reports, or report directories under other
names is normal and the page handles it by listing what it found rather than
expecting a fixed pair.

### Browsing a report

```
┌──────────────────────────────────────────────────────────────────────┐
│ e_coli_core.xml            iJR904.omex · 2 reports · 95 reactions    │
├──────────────────────────────────────────────────────────────────────┤
│  report: [ cobrapy ▾ ]   compare with: [ fbc-core ▾ ]   [ compare ]  │
├──────────────────────────────────────────────────────────────────────┤
│ metadata │ objective │ FVA │ gene deletion │ reaction deletion       │
├──────────────────────────────────────────────────────────────────────┤
│ filter ▸ [                    ]            1000 rows   [ .tsv ]      │
│                                                                      │
│  reaction        flux        status      minimum    maximum          │
│  ACALD        -0.000000   optimal      -0.000000   0.000000          │
│  ACALDt       -0.000000   optimal      -0.000000   0.000000          │
│  ...                                                                 │
└──────────────────────────────────────────────────────────────────────┘
```

One route per report, one tab per table, with the table virtualised: genome scale
models reach tens of thousands of rows and the DOM cannot hold them. Filter by
identifier, sort by any column, and download the table as the TSV the module
writes.

The metadata tab shows what the report asserts about its own provenance: the
software and versions, the solver and its version, the model's md5 and sha256, the
identifier, the date, the environment. This is the part a curator checks first and
it should not be buried.

### Comparing two reports

The comparison is a module call taking two report documents and returning a
verdict. The page renders it. Tolerances, the handling of infinities, of missing
values, and of flux variability ranges are the module's business and are described
in the companion design.

```
┌──────────────────────────────────────────────────────────────────────┐
│ cobrapy  vs  fbc-core                              ✓ reports agree   │
├──────────────────────────────────────────────────────────────────────┤
│ objective            1/1    ✓                                        │
│ FVA                  95/95  ✓                                        │
│ gene deletion       137/137 ✓                                        │
│ reaction deletion    95/95  ✓                                        │
└──────────────────────────────────────────────────────────────────────┘
```

When they disagree, the rows that disagree are the whole point, so they come
first, with both values, the difference and the tolerance that was missed. A
summary saying "4 differences" without showing them is useless to a curator.

### Running in the client

The run is sharded work over a pool of workers.

Each worker loads the module once and holds one parsed model. The pool size
defaults to `navigator.hardwareConcurrency - 1`, clamped to at least one and to
whatever the measured memory ceiling allows, and the visitor can change it.

The shard plan, in order:

1. The objective, as one task. It is a single optimisation, it is fast, and it is
   the thing most likely to fail on a model that cannot be FROGged. Failing in the
   first second beats failing in the fifth minute.
2. Flux variability, sharded over reaction subsets.
3. Reaction deletion, sharded over reaction subsets.
4. Gene deletion, sharded over gene product subsets.

The ABI already takes `reactions` and `genes` subsets for exactly these three, so
sharding needs no new request shape. It does need the identifiers to shard over,
which is a contract item below: the page must not read them out of the SBML itself.

The shards are genuinely independent, which was checked rather than assumed.
`fva_with` solves the objective itself before holding it at a fraction of its
optimum, and the deletion functions take the objective by index and solve their
own reference. No shard needs state from the objective task or from any other
shard. One extra optimisation per shard is the price, and it is negligible against
the shard's own work.

Shard size is chosen so that one shard takes roughly one second on the model at
hand, measured from the first few shards rather than guessed, because that is what
makes progress move visibly and cancellation feel immediate.

```
┌──────────────────────────────────────────────────────────────────────┐
│ FROG · iJR904                                            [ cancel ]  │
├──────────────────────────────────────────────────────────────────────┤
│ ✓ objective                                                   0.4 s  │
│ ✓ flux variability          1075/1075                          48 s  │
│ ▸ reaction deletion   ███████████░░░░░░░░░  612/1075           27 s  │
│   gene deletion                0/904                                 │
├──────────────────────────────────────────────────────────────────────┤
│ 7 workers · elapsed 1:16 · about 2:10 left                           │
│                                                                      │
│ Long run. Running locally uses every core and also gives you the     │
│ cobrapy report to compare against.   [ show me the command ]         │
└──────────────────────────────────────────────────────────────────────┘
```

Progress is finished shards over total shards, per table, which is a real number
backed by completed work. The estimate comes from the measured shard rate and is
presented as an estimate. Elapsed time is shown because it is the one number that
is certainly true.

Cancellation terminates the workers. WebAssembly offers no way to interrupt a call
in progress, so `terminate()` is the mechanism and the shard in flight is lost.
Partial results are discarded rather than presented as a report, because half a
FROG report is not a FROG report.

A worker that dies, from memory pressure or anything else, is reported as a failed
run with the reason, not retried silently into a slow loop.

### When the run finishes

The fragments are merged into a report by the module, which supplies the metadata.
The page shows it in the same browsing views as any report read out of an archive,
so there is one report view and not two.

The page then hands the module the archive it started from, or the bare model, and
the report, and gets archive bytes back. Whatever was already in the archive
survives, including a report from an earlier run, and a bare model gets a new
archive with itself as the master entry. Which of those happens is the module's
decision, made once for all three hosts, not the page's.

The download is a COMBINE archive holding the model and `FROG/fbc-core/`, which is
a complete and valid FROG archive. Beneath the download, one line: that a second
independent report from cobrapy strengthens the curation, and the command that adds
one to this archive. One line, stated once, not a banner and not a warning. The
page does not call its own output incomplete, because a single backend report is
what the FROG specification allows.

```
┌──────────────────────────────────────────────────────────────────────┐
│ ✓ FROG complete · iJR904 · 3:26                                      │
│                                                                      │
│   [ download iJR904.omex ]   [ browse the report ]                   │
│                                                                      │
│   A second report from cobrapy strengthens this curation.            │
│   runfrog iJR904.omex --cores 8          [ copy ]                    │
└──────────────────────────────────────────────────────────────────────┘
```

### Handing off to local Python

When the measured rate says the run will take longer than a few minutes, the page
says so while the run continues, and offers the command that does it locally. It
does not cancel on the visitor's behalf.

The panel is static text the page assembles: the command, a core count the visitor
picks with the maximum taken from their own machine, and what the local run adds,
which is every core through rayon and the cobrapy report the browser cannot
produce. A copy button, and nothing else. No download of a script, because a page
that hands out executable files is the security problem this design exists to
remove.

### What the Python package becomes, as context

Not this branch's work, but the page's handoff command has to match it, so it is
written down.

`runfrog` takes a model or an archive, produces the cobrapy report, gets the
`fbc-core` report through the binding, compares them through the binding, prints
the verdict to the console, and writes the archive. Parallelism comes from
cobrapy's own processes and from rayon on the Rust side, with a core count flag.
There is no queue, no task object, no dictionary shaped for a web response, and no
second progress system. `frog_task` and the `content` dictionary it returns exist
only because something had to be serialised to a FastAPI response, and both go.

That is the `fbc-core` backend branch's change, alongside the binding work on
`frog.py` and `compare.py`. The dependency runs one way: this branch needs the
command's final spelling and its core count flag before the handoff panel can
print anything real, and until then the panel is built against the spelling above
and verified against the shipped command before merge.

### Publishing

`sbml4humans` already publishes this shape and its workflow is the model: the
application at the Pages root, the Zensical documentation under `/docs/`.

`docs.yml` builds the frontend and the documentation, assembles a `pages/`
directory with `frontend/dist` at the root and `site/` under `docs/`, adds
`.nojekyll` and a `CNAME` holding `runfrog.de`, and uploads that.

The site is served from `https://runfrog.de/`, the address the old server used, and
the documentation moves to `https://runfrog.de/docs/`, which is Zensical's new
`site_url`. GitHub issues and renews the certificate; there is nothing to operate.
The DNS records are a change outside this repository and are a prerequisite for the
first deploy rather than part of it, so the workflow is written to work at either
address and `base` is left relative. `matthiaskoenig.github.io/fbc_curation/` keeps
serving the same build, since Pages answers both once a custom domain is set.

Vite's `base` is `"./"` so the build does not care what prefix it is served under,
and the router uses hash history. That pairing is what `sbml4humans` does and it is
the robust choice here: a static host answers a deep link to a history-mode route
with its own 404, and the usual remedy of copying `index.html` to `404.html` then
resolves the relative asset paths against the wrong directory under a subpath.
Hash history makes the question disappear, at the cost of a `#` in the URL. The
`?url=` and `?example=` parameters stay before the hash, so a shared link to a
model keeps working.

The content security policy is a `<meta>` element, because Pages sends no headers:
`script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self'`, `object-src 'none'`,
`base-uri 'self'`, `form-action 'self'`, and `connect-src 'self' https:` for the
`?url=` fetch. `'wasm-unsafe-eval'` is required to instantiate the module and is
the narrowest permission that allows it.

The module loader must fall back from `instantiateStreaming` to instantiating from
bytes, because a host that serves `.wasm` with the wrong MIME type otherwise
breaks the page with no useful message.

### What proves it works

Three tests carry the weight.

A parity test, against the existing example archives as fixtures. This is the test
that makes "one implementation of the format" true rather than aspirational, and
its scope needs stating precisely, because the obvious version of it cannot pass.

What is compared: the `fbc-core` report's four tables, as serialised TSV, byte for
byte, and the model's md5 and sha256. Those are the parts that must be identical
and that the page can reproduce.

What is not compared byte for byte: `frog_date`, `software` and `environment`.
A report's provenance records the environment that produced it, so a browser's
differs from Python's by design, and a test demanding equality there would be
asserting something false. Those fields are checked for presence and shape
instead - and `software.solver.version` is checked for being present at all, since
a report missing it is already known not to survive a write and a read back.

What is also not compared: the whole archive as a zip. Entry order and any stored
timestamp are not part of the FROG format. Under approach B the page and Python do
share one archive route, so this could tighten to a byte comparison later; it is
not relied on now. The manifest and the set of entry locations and formats are
compared; the container's bytes are not.

An end to end test, in Playwright: load an example, run it to completion, read the
four tables, compare the two reports in an uploaded archive, download the archive.

A cancellation test: start a run on a model large enough to take seconds, cancel
it, and assert that the workers are gone, that no partial report is shown, and
that the page is usable afterwards.

## What `fbc-core` must expose

These are requirements on the companion design's work, discovered by designing the
page against it. Four are additions to what that document already plans.

All four are filed in `matthiaskoenig/fbc-core`, which is where the work happens:
[#5](https://github.com/matthiaskoenig/fbc-core/issues/5) the report, its metadata
and the files it consists of; [#6](https://github.com/matthiaskoenig/fbc-core/issues/6)
the comparison; [#7](https://github.com/matthiaskoenig/fbc-core/issues/7) the model
handle and `describe`; [#8](https://github.com/matthiaskoenig/fbc-core/issues/8) the
core count flag. Issue #5 also records that `fbc-core-omex` is superseded, so the
companion design's paragraph about it needs updating on whichever branch owns that
document.

1. **A parsed model handle.** The ABI today is `run(modelText, request)` and
   parses the document on every call. Sharded work makes hundreds of calls against
   one model, so the parse would be paid hundreds of times. The page needs
   `load(modelText) -> handle` and `run(handle, request)`, with the handle living
   in one worker's module instance. Without this, shards must be few and large,
   which costs honest progress and responsive cancellation. This is the most
   important item here.
2. **A description of a loaded model.** To shard, the page needs the reaction and
   gene product identifiers; to summarise a model before running, it needs the
   counts of reactions, metabolites, genes and objectives, the objective
   identifiers, and whether the document carries fbc information at all. None of
   that is in the ABI today, and the only alternative is parsing SBML in
   TypeScript, which is the anti-goal. A `describe(handle)` answers all of it at
   once.
3. **Report assembly from fragments.** Workers return table fragments. Something
   has to merge them into a report with its metadata, and it must not be the page.
   A call taking the fragments plus the date and the filename, returning the
   report, keeps the format in one place.
4. **`fbc-core-omex`: one archive route.** A thin wrapper over
   `pymetadata-core`'s Rust crate, not its own zip and manifest code. In goes a
   model and a set of reports, out come archive bytes; in go archive bytes, out
   come the model and the reports in it. Exposed on the ABI so the page reaches it,
   on the pyo3 binding so Python reaches it, and directly so the command line does.
   Every FROG location, every format URI, and every decision about an archive's
   layout lives here and nowhere else.
5. **Comparison of two reports with no model**, which the companion design already
   plans. The request shape has to allow an absent model, since the ABI's entry
   point currently requires document text.
6. **A core count flag on the native command line**, so the page's handoff command
   is real.

Items 1 and 2 are what the second milestone waits on. Until they exist the page
can run a model only at whole-table granularity, which is the first milestone.

## What is left to the builder

- Component and store boundaries, routes, and the shape of the Pinia state.
- The virtualised table: an existing component or a small purpose built one.
- Shard sizing policy beyond "measure the first few and target about a second".
- How the memory ceiling is measured and what the page does as it approaches it.
- Whether the examples ship as files in the build or are fetched from the same
  origin on demand.
- Visual design within Tailwind, and whether any of `sbml4humans`' components are
  worth extracting rather than copying.
- The exact wording of the local Python handoff.

## Calls made while writing this up

Recorded so they can be checked rather than discovered later. Each was a question a
builder would otherwise have had to guess at.

- Hash history, not history mode with a `404.html`. Reason above.
- The parity test's scope, narrowed from "the archive, byte for byte" to the four
  tables and the model hashes. The original claim could not have passed.
- Two milestones, with the first built against the published `fbc-core@0.1.1` at
  whole-table granularity.
- The typed wrapper stays upstream in the `fbc-core` npm package.
- `frog.json` is parsed in a worker, and sorting and filtering happen in the page
  over plain rows.
- `describe(handle)` added to the contract rather than parsing SBML in TypeScript.
- Persistence is `localStorage` for the worker count and the theme, and nothing
  else. No cached reports.

## Decided in review

The three questions this design opened have been answered and are written into the
sections above. Recorded here so the reasoning is not lost.

1. **The Python slimming belongs to the `fbc-core` backend branch**, which already
   has `frog.py` and `compare.py` open. This branch does not touch `src/`. It is a
   non-goal above, with the resulting Python command described as context because
   the page's handoff panel has to print it.

2. **A browser report is a complete FROG report, with a nudge.** It is written
   under the `fbc-core` key, the archive it produces is a valid FROG archive, and
   the dashboard adds one line saying that a second independent report from cobrapy
   strengthens it, with the command that adds one. A single backend report is what
   the FROG specification allows, so claiming otherwise would be wrong; saying
   nothing about cobrapy would drop the two-independent-paths idea that is the
   whole point of FROG in this project.

3. **`runfrog.de` is pointed at the Pages site**, with a `CNAME` in the published
   directory and the documentation at `runfrog.de/docs/`. The DNS change happens
   outside this repository and gates the first deploy, not the build.

4. **`fbc-core-omex` is the one archive route**, over `pymetadata-core`'s Rust
   crate, reached identically from Rust, Python and the browser. Approach D, which
   split the container from the format and let each host carry the pieces itself,
   was chosen and then withdrawn: it leaves no single route, so the code that
   decides an archive's layout gets written three times. The objections raised
   against B did not survive examination. The dependency between two of our own
   libraries is how they already relate, and neither publishes library crates to
   crates.io yet, so nothing is blocked there. The remaining objection was that B
   is slower to build, which is a development cost and not a reason.

5. **Every archive feature waits on `fbc-core-omex`**, and that is scheduled rather
   than worked around. Opening an archive, browsing the reports in it, comparing
   them and adding a computed report to it all move to the second milestone. The
   first milestone takes a bare SBML document and shows its four tables.
