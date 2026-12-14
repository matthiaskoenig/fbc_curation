# The website

FROG runs in a browser at [runfrog.de](https://runfrog.de), with nothing to install. The
model is read, analysed and shown in the page: it is never uploaded, and the site has no
server that could receive it. The engine is
[`fbc-core`](https://github.com/matthiaskoenig/fbc-core), the same Rust implementation the
Python package uses, compiled to WebAssembly. A genome scale model is within reach of a
browser, including `iJR904` with 1075 reactions. Runtime depends on the worker count,
hardware, and arithmetic selected.

![The website](images/screenshots/website-home.png)

## 1. Provide a model

A model reaches the page in four ways: dropped onto the page, chosen with the file picker,
fetched from a link, or taken from the examples that ship with the site. It can be a plain
SBML document or a COMBINE archive.

![Providing a model](images/screenshots/website-model.png)

A COMBINE archive is opened rather than refused: the page takes the model out of it, named
as the archive's manifest names it. If the archive already carries FROG reports, they come
with it and the run is compared against them - see [Comparison](#comparison) below.

A link has to be served over `https` and the host has to permit reads from another site.
Many do not, and the page says so rather than failing silently. The examples need no
network at all.

Files and downloads are limited to 64 MiB. Downloads and parsing operations time out
after 60 seconds; solver runs can take longer and can be cancelled. The file limit
applies to the compressed archive, not the combined size of its expanded contents.

A model can also be carried in the address, so a link opens it with no further clicks:

```
https://runfrog.de/?url=https://example.org/model.xml
https://runfrog.de/?example=e_coli_core
```

## 2. Run the analysis

![Running the analysis](images/screenshots/website-settings.png)

**Arithmetic** chooses how the engine solves:

| Choice | What it does |
| --- | --- |
| Optimization | Floating point, as every other FROG implementation uses. This is the default, and a report produced this way compares with one produced anywhere else. |
| Exact | Rational arithmetic, with no rounding anywhere. The same answers without floating point error, and much slower. Worth it when a value sits on a tolerance. |
| Both | Each table twice, so the two can be held side by side. |

**Workers** chooses how many run at once. Each worker gets its own copy of the engine, so
the page stays responsive while the analysis runs; the main thread never does the solving.
The tables are split into pieces by reaction and by gene product, so the workers share the
large tables rather than taking one each: more workers make the variability analysis itself
finish sooner, not just the three other tables alongside it.

A cobrapy report cannot be produced in a browser, because cobrapy is Python. To get one,
and a comparison of cobrapy against fbc-core, use the `runfrog` command line tool described
in [the command line tool](cli.md).

## How long it takes

The page says. Before it solves anything it asks the engine what the model holds, so it
knows how many rows each table will have, and the bar then counts rows answered out of rows
the model has. Once each table has answered its first piece, the page has measured what a
row of that table costs on your machine and says how much longer the run has.

The estimate is a measurement, not a table of constants, because no table of constants
would work. What a row costs varies by far more than model size suggests: measured on one
machine, genome scale models take much longer per row than *E. coli* core. Solver
updates also change these costs. The estimate uses the current run's measurements
rather than timings recorded with a previous engine version.

What to expect, in a browser, with eight workers:

| Model | Reactions | Gene products | Rows | Typical wait |
| --- | --- | --- | --- | --- |
| *E. coli* core | 95 | 137 | 328 | under a second |
| iJR904 | 1075 | 904 | 3055 | about 4 seconds |

The iJR904 figure is the median of three Chromium runs with fbc-core 0.1.7 and
feasible 0.5.4 on one development machine (3.85, 3.83, and 3.83 seconds). It is
an example measurement, not a deadline or a prediction for every device.

The exact arithmetic is far slower than the optimization one, and **Both** does the work
twice. A genome scale model in exact arithmetic is minutes, which is the case for running it
from [the command line](cli.md) instead: the same engine, natively compiled, is an order of
magnitude quicker than a browser can be.

## The tables

A bar across the top says how far along the run is, and each table reports as it finishes,
with a check and its row count:

![The four tables, finished](images/screenshots/website-steps.png)

The bar counts completed rows across the tables, including partial tables. There are
four tables for one arithmetic and eight for both. Each completed piece contributes
its actual row count. A table being computed also shows a moving mark while its next
piece is running; no progress is invented inside a solve.

The run can be cancelled while it is going; nothing partial is kept.

### Flux variability

![Flux variability](images/screenshots/website-fva.png)

Beside the numbers, each reaction's range is drawn on a scale shared by the whole table, so
two reactions can be compared by looking at them. The scale is a sign preserving logarithm,
and the header says so: a flux table holds exchange bounds of a thousand beside ordinary
fluxes of a hundredth, and drawn linearly the bounds would take the whole width and leave
every other reaction on top of zero. The grey tick marks where zero falls, and a bound the
solver answers as a residual of a few times `1e-9` is drawn on it: that is below the
absolute tolerance the FROG specification compares reports at, so it is zero.

### Reaction and gene deletion

![Reaction deletion](images/screenshots/website-reaction-deletion.png)

Each deleted reaction or gene is drawn against the objective's optimum, in three colours:

- **green** - the objective survived the deletion unchanged
- **amber** - the objective dropped but the model still grows
- **red** - the deletion was lethal

Every column sorts, and the filter box narrows the rows by any text in them. Numbers are
shown to six significant digits; the exact value the engine returned is in the cell's
tooltip.

### Choosing the arithmetic

A run in both arithmetics answers the same four questions twice. It does not get eight
tabs: there are four, one per table, and which arithmetic they show is chosen beside them.

![The arithmetic beside the tables](images/screenshots/website-arithmetic.png)

The choice follows through everything the tab does, including the name of the file it
saves - `e_coli_core_fva.tsv` for optimization, `e_coli_core_fva_exact.tsv` for exact.

### Comparison

There is one more tab whenever there are two reports to hold against each other: a run in
both arithmetics, a model opened from an archive that already carried a FROG report, or
both at once. Where there is more than one pair, the pair is chosen at the top.

![A run compared against the report its archive carried](images/screenshots/website-comparison.png)

Two values are the same answer when they are within `1e-6` absolute plus `1e-4` relative of
each other, which is what the FROG specification says under "Treating numeric values" and
what `fbc_curation.compare` applies to two reports. A status is compared exactly: no
tolerance forgives an answer that changed from optimal to infeasible. A value one side has
and the other does not is a difference, not agreement - the two solvers disagreed about
whether there is an answer at all.

Where the two differ, the tab names the row, the column, both values, and how far apart
they are, absolutely and relatively, so a difference can be judged rather than just
counted. A difference found in one table is reported while the others are still being
computed.

This is how a cobrapy report is checked against this engine without leaving the browser:
produce the archive with `runfrog`, open it here, and run. The reports in it are compared
against what the page computes, table by table.

Comparing whole FROG reports - every table, the metadata, the severities, and what the
outcome is called - is the format's job and is being built once in
[fbc-core](https://github.com/matthiaskoenig/fbc-core/issues/6), rather than a second time
here. `runfrog` already gives that verdict from the command line.

## Taking the results away

The whole report saves as a COMBINE archive, which is what a FROG report is:

![Saving the report](images/screenshots/website-archive.png)

Inside it:

```
manifest.xml                              what each file is, by COMBINE format URI
e_coli_core.xml                           the model the report is about
FROG/fbc-core/metadata.json               what computed it, and the model's md5 and sha256
FROG/fbc-core/01_objective.tsv
FROG/fbc-core/02_fva.tsv
FROG/fbc-core/03_gene_deletion.tsv
FROG/fbc-core/04_reaction_deletion.tsv
```

A run in both arithmetics writes two report directories, `FROG/fbc-core` and
`FROG/fbc-core-exact`, both declared in the manifest. The tables carry the format's own
column names rather than the page's, and every number is at full precision rather than at
the six digits the page displays.

An archive written here opens anywhere a FROG archive does, `runfrog` included, and the
reverse holds: an archive `runfrog` wrote opens in the page.

Each table also saves on its own as a TSV file from its own tab, with the engine's column
names - the whole table, not the rows the filter happens to leave.

The archive is written in the page for now. It is being built once in
[fbc-core](https://github.com/matthiaskoenig/fbc-core/issues/9), so that Rust, Python and
the browser share one writer rather than three that drift apart; when it lands, this page
will call it.

## Both themes

The page follows the system theme and can be set to either, with the control in the header.

![Dark theme](images/screenshots/website-dark.png)
