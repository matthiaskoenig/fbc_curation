# A Rust-first FROG, with cobrapy as the second opinion

**Status:** draft for review. Nothing in it is built yet.

**Date:** 2026-12-08

## Intent

FROG curation exists so that someone else can reproduce the numbers a model is
published with. Today `fbc_curation` does that twice over, once through cobrapy
and once through `fbc-core`, and everything around those two runs - the report
model, the TSV and JSON files, the COMBINE archive, the comparison - is Python.
That Python is what stops the whole analysis from running in a browser, and it is
also the part that has drifted: the report model has been implemented once in
Python and once, partially, in Rust, and the places where the two disagreed are
where the bugs were.

The aim is to move everything except cobrapy itself into Rust, so that a complete
FROG report - metadata, four tables, TSV, JSON, and a downloadable COMBINE archive
- can be produced by a page with no backend, and so that there is exactly one
implementation of the report format. cobrapy stays, in Python, for the one thing
it is uniquely useful for: producing an independent second solution to compare
against.

## Why now

Three things have just landed that make this the right moment.

`fbc-core` computes all four FROG tables and agrees with cobrapy on every example
model in the repository. The engine question is settled, so what is left is
format and plumbing.

The engine is now fast enough that the browser is a serious host rather than a
demonstration: a genome scale model's report went from 1347 s to 146 s, and a
small model's from 110 ms to 30 ms.

`fbc_curation` has just dropped cameo, so there is one Python backend left to
think about rather than two.

## Goals

- A complete FROG report, including metadata, produced entirely in Rust.
- The five FROG TSV files and the FROG JSON written by Rust, byte for byte what
  the current Python writes.
- A COMBINE archive produced in Rust, as bytes, so a browser can offer it as a
  download and a command line tool can write it to a file.
- Report comparison in Rust, with the FROG specification's tolerances, exposed to
  Python so that a cobrapy report can be compared against a Rust one.
- One implementation of the report format, used by the command line, by Python,
  and by the browser.
- cobrapy still able to produce a full FROG report, as the independent second
  opinion. This is the reason the Python package continues to exist.

## Non-goals

- Reimplementing cobrapy, or any part of constraint based modelling that is not
  needed for FROG.
- Writing SBML. `fbc-core` reads SBML and does not need to write it.
- Replacing `pymetadata` for general COMBINE archive work. Only the FROG archive
  is in scope, and only the parts of the manifest a FROG archive needs.
- A Rust reimplementation of the website.

## Anti-goals

These would make the work a failure even if every goal above were met.

- **The browser module gaining imports.** It declares none today: it cannot reach
  a clock, a file or a network, which is what makes it safe to hand a model to.
  Every design decision below that looks awkward - the date passed in as a
  parameter, archives produced as bytes - exists to keep that true.
- **Two report models again.** If Python keeps its own pydantic definition of the
  report alongside a Rust one, this work has achieved nothing and added a
  binding. Python may keep thin types for its own ergonomics, but the format is
  defined in one place.
- **Python losing the ability to produce a second report.** The whole value of
  FROG is two independent paths agreeing. If the Python side becomes a thin
  client of the Rust side with no independent computation, there is nothing left
  to compare.

## Constraints

- **No ambient inputs in the browser.** No clock, no filesystem, no network. The
  report's date and the model's filename are parameters, not things the engine
  discovers. The archive comes out as a byte vector.
- **Byte compatibility with the current output.** Published FROG archives exist.
  The TSV column order, the number formatting, the JSON field names and the
  manifest formats are fixed by what is already in the wild and by the FROG
  specification, not chosen here.
- **`software.solver.version` must be present.** A report with it missing does
  not survive a write and read back, which is already known from a validation
  failure this autumn.
- **One wheel per platform, abi3.** The Python extension stays abi3 so that one
  wheel serves 3.12 and later.
- **The engine is pure Rust.** No C dependency may enter, because that is what
  the wasm target forbids and what cost cameo its place.

## Approaches

### A. Rust owns the format; Python keeps cobrapy and binds the rest

`fbc-core` grows the full report, the archive and the comparison. `fbc_curation`
keeps its name, its command line and its cobrapy curator, and calls into
`fbc-core` for everything else. The two sides exchange FROG JSON, which is the
specification's own format, so the seam between them is a published format rather
than a private API.

What it costs: the Python package's public report model changes shape, and anyone
importing `fbc_curation.frog` sees a different thing. The comparison has to be
written once more, in Rust, and proven equal to the Python one.

What it buys: one format implementation; a browser that does the whole job; the
Python package reduced to the part that justifies it.

### B. Keep both implementations and grow the Rust one alongside

Leave the Python report model in place as the reference, and let `fbc-core` build
its own for the browser.

Rejected. This is approximately the current state, and the drift between the two
is where the defects have come from. It also means the browser and the command
line can disagree about the format while both being right about the numbers,
which is the worst failure mode for a tool whose purpose is reproducibility.

### C. Rust drives cobrapy

`fbc-core`'s command line calls Python to get the second report.

Rejected. It inverts the dependency: a Rust tool that needs a Python environment
is harder to ship than either half, and it does nothing for the browser, which
cannot call Python at all.

**Recommendation: A.** It is the only one of the three that gets the whole
analysis into a page, and the only one that leaves one definition of the format.

## The shape of the work

Four new pieces in `fbc-core`, then one change in `fbc_curation`, then the page.

### `fbc-core-frog` grows the whole report

Today it computes four tables. It gains the metadata record - creators, software
tools with versions, the solver, the model's md5 and sha256, the report
identifier, the date, the environment - and the report type that holds the tables
together. The date and filename are parameters. Hashing is pure Rust.

### TSV and JSON

The five TSV files and the FROG JSON, written and read. Reading matters as much as
writing: the comparison takes two reports, and one of them will have come from
cobrapy.

The test that settles this is not a unit test. It is that every FROG archive in
`fbc_curation`'s examples round trips: read the Python-written files, write them
again from Rust, and compare bytes.

### `fbc-core-omex`

A COMBINE archive is a zip with a `manifest.xml`. In goes a model and a set of
reports, out come bytes. No path touches a filesystem inside this crate, so it
works unchanged in the browser; the command line writes the bytes to a file and
the page offers them as a download.

Reading archives is needed too, because the comparison's input is often an
archive someone was sent.

### `fbc-core-compare`

The FROG specification's comparison: a tolerance of the form
`|a-b| < atol + rtol * max(|a|,|b|)`, with infinities compared exactly, missing
values treated as missing rather than as zero, and flux variability values
checked for being within a range rather than equal to a number.

This is the piece most worth being careful with, because it decides whether two
reports "agree", and a comparison that is too generous makes the whole exercise
worthless. It is ported from `compare.py` and tested by running both against the
same pairs of reports and requiring the same verdict, including on the pairs that
currently disagree.

### `fbc_curation` becomes the cobrapy side plus a binding

`frog.py` stops defining the format and starts wrapping the Rust one. `compare.py`
becomes a call. `worker.py` orchestrates: one report from cobrapy, one from
`fbc-core`, compare, write the archive. The cobrapy curator is untouched, which is
the point.

Whether `runfrog` stays the primary command line or becomes a shim over
`fbc-core`'s is an open question below.

### The page does the whole job

The demo becomes the product: load a model, get the four tables, download a
COMBINE archive. Nothing is fetched, nothing is uploaded.

## What is left to the builder

- Crate boundaries within `fbc-core` beyond the four named pieces.
- Whether the metadata record is one type or a type per section.
- How the Python wrapper presents the report: a thin class per table, or
  dictionaries and data frames as today.
- The TSV number formatting helper, which must match Python's `%g`-style output
  exactly and is a detail best settled against the round-trip test.

## Open questions

These change what gets built, so they are for Matthias rather than for the
builder.

1. **Does `runfrog` stay the entry point people use?** The alternative is that
   `fbc-core`'s command line becomes primary, produces the archive on its own,
   and `runfrog` exists only to add the cobrapy report. That would make the Rust
   tool installable with no Python at all, at the cost of two command lines that
   do nearly the same thing.

2. **Is `fbc_curation.frog` a public API?** If runfrog.de or anything else imports
   those pydantic models, the wrapper has to keep their shape, which constrains
   the Python side considerably. If not, the wrapper can be whatever is simplest.

3. **Where does the website compare reports?** If the browser does it, the
   website needs no FROG code at all and the comparison ships in the module. If
   the server does it, Python keeps a comparison call.

4. **Does the browser need to produce the cobrapy report too?** It cannot. So a
   page-only report is a single-backend report, and the question is whether that
   is presented as a complete FROG report or as one half of one.
