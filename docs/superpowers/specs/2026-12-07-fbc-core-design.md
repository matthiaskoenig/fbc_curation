# fbc-core: a Rust FBC engine and an independent FROG witness

Design document, 2026-12-07.

Drives [fbc_curation#112](https://github.com/matthiaskoenig/fbc_curation/issues/112).

## Intent and why

`fbc_curation` creates FROG reports with two backends, cobrapy and cameo, and
compares them against each other. The cameo backend is a vendored and patched
copy of a package which is no longer maintained: `src/fbc_curation/cameo` holds
four files of copied cameo code, and the flux variability analysis in it had to
be edited again in the specification conformance work of
[#110](https://github.com/matthiaskoenig/fbc_curation/pull/110). Its gene
deletion was wrong for years ([#108](https://github.com/matthiaskoenig/fbc_curation/issues/108)):
every value equalled the wild type, because the essentiality test evaluated an
empty gene-protein-reaction association. Nobody noticed, because the second
backend was not independent enough to contradict the first in a way anybody
looked at.

`fbc-core` replaces it with a Rust engine which we own. It is written for two
jobs at once:

1. **An engine.** A fast implementation of the constraint-based algorithms which
   is usable outside FROG, in `slidesim` and in other contexts, natively, from
   Python, and in the browser.
2. **A witness.** An implementation independent of cobrapy, whose agreement with
   cobrapy means something, and which can say *why* a result is infeasible
   rather than reporting a tolerance verdict.

The second job is what makes the project worth doing rather than buying. The
open problems of FROG today are numerical, not architectural: near-zero flux
variability bounds which differ between solvers, `infeasible` statuses which are
tolerance artefacts, and a solver which is not deterministic between runs on the
same model. A witness which carries a certificate addresses the cause.

## Goals

- The four FROG algorithms: flux balance analysis of every objective of the
  model, flux variability analysis, single reaction deletion, single gene
  deletion, with results which agree with cobrapy within the tolerances of the
  FROG specification.
- SBML Level 3 `fbc` Version 2 and Version 3 reading, including objectives, flux
  objectives, flux bounds, gene products and gene-protein-reaction associations.
- A library callable from Rust, from Python, and from JavaScript in the browser,
  with the browser running the real algorithms client-side and not calling a
  service.
- Speed: genome-scale models, and flux variability analysis and deletions which
  reuse the simplex basis rather than solving each subproblem from scratch.
- Replace the cameo backend of `fbc_curation` completely, and keep the FROG
  report byte-format and the public Python API of `fbc_curation` unchanged.
- Certificates for infeasible and unbounded outcomes.

## Non-goals

- A general metabolic engineering toolbox. No strain design, no media
  optimisation, no sampling, no dynamic flux balance analysis in the first step.
- Mixed-integer formulations: no loopless flux balance analysis, no MOMA, no
  ROOM, no minimal media.
- Writing SBML. `fbc-core` reads models; it does not write them.
- Replacing cobrapy. cobrapy stays the reference the witness is compared with.
- A solver of our own. The optimization engine is a dependency.

## Anti-goals

Things which would make this a failure even if the code works:

- A second implementation which is not actually independent. If `fbc-core`
  shares code, a solver, or a tolerance convention with cobrapy to the point
  that the two cannot disagree, the comparison stops being evidence and the
  project has achieved nothing but speed.
- A silent wrong answer. A deletion which reports the wild type value, which is
  exactly what cameo did, is worse than a crash. Every algorithm needs a test
  which fails if the knockout does not happen.
- Being pinned out of the browser. If `fbc-core` ends up needing a C or C++
  library, it leaves the distribution story of `sbmlsim-core` and most of the
  reuse argument disappears.
- A parser of our own. If `fbc-core` grows a second SBML reader next to the one
  in `sbmlsim-core`, both rot.

## Constraints

- `sbmlsim-core` is the family's SBML reader and the parsing belongs there.
- MIT license, so a GPL dependency is excluded. This rules out GLPK and the
  `kair` crate.
- **The browser is a hard requirement, not a preference.** `fbc-core` must run
  client-side in JavaScript with no backend, so everything in the core path has
  to build for `wasm32-unknown-unknown`. This rules out HiGHS, CLP, SCIP and
  anything else reached through C or C++, and it is why `crates/csolvers` of
  `sbmlsim-core` (SUNDIALS and KLU through `cc`) cannot be a model for this
  crate. It is the constraint which no fallback may give up.
- `sbmlsim-core` conventions: edition 2024, toolchain 1.100.0, shared workspace
  version, `cargo clippy --all-targets --all-features -- -D warnings`,
  `cargo fmt --check`, a per-crate `wasm32-wasip1` lint step in CI, release
  branch `release/x.y.z` with `release-notes/x.y.z.md`.
- The FROG report format is fixed by the FROG specification and by the
  `fbc_curation` schema. `fbc-core` produces the numbers, not the format.

## Approaches

Three ways were considered.

**A. Everything inside the `sbmlsim-core` workspace.** Add a `crates/fbc` which
holds the typed `fbc` model, the linear program, and the algorithms, and wire it
into `crates/python` and `crates/wasm` the way `crates/stats` and
`crates/sampling` are wired. One repository, one release train, Python and
WebAssembly almost free. The cost is that `sbmlsim-core` takes on a linear
programming dependency it does not need for ordinary differential equation work,
and its release cadence has to cover FBC as well.

**B. Parsing in `sbmlsim-core`, algorithms in a separate `fbc-core`.** Chosen.
Two stages. First, `crates/sbml` of `sbmlsim-core` learns the `fbc` package and
`sbmlsim-sbml` is published with it. Then `fbc-core` is its own workspace which
depends on the published `sbmlsim-sbml` and on the solver. It matches the shape
of the rest of the family (`pymetadata-core`, `pkpdutils-core`,
`sbml4humans-core`), it keeps the two concerns in separate release cycles, and
the first stage makes `sbmlsim-sbml` a genuinely general SBML reader, which is
worth having on its own. The cost is cross-repository release coordination
whenever the parser changes, and the Python and WebAssembly plumbing is written
a second time.

**C. A standalone `fbc-core` with its own reader.** Quickest to a working flux
balance analysis, and maximally independent, which has some appeal for a
witness. Rejected: it forks SBML parsing and we would own two readers for good.

**Decision: B.** The deciding argument is that stage one is useful whether or not
`fbc-core` is ever finished, and that a separate crate keeps the solver out of
`sbmlsim-core`.

## The optimization engine

[`feasible`](https://github.com/cgaray/feasible), `MIT OR Apache-2.0`, chosen in
the conversation.

Why it fits, in order of importance:

1. **It builds for `wasm32-unknown-unknown`** (single-threaded; multi-threaded
   natively). It is pure Rust with no C and no FFI: the dependencies are `faer`,
   `flate2`, `serde_json` and `ctrlc`, and the library sets
   `#![forbid(unsafe_code)]`. Nothing else credible in this space can go to the
   browser.
2. **Warm start.** `Options::warm_start(basis)` reuses an optimal `Basis` after
   changed bounds or changed objective coefficients. Flux variability analysis is
   `2N` re-solves and the deletions are `N` re-solves of a problem which differs
   from its predecessor in one or two bounds; this is the whole performance
   argument of the project.
3. **Certificates.** Infeasible and unbounded are reported only with a verified
   Farkas proof or an improving ray, never on a tolerance. There is also an
   `exact` feature with rational arithmetic and VIPR certificates. This is what
   lets the witness say *why*.
4. The implementation follows the literature: dual simplex with dual
   steepest-edge pricing, a bound-flipping ratio test with Harris tolerances,
   cost perturbation, Markowitz threshold pivoting, Forrest-Tomlin basis updates,
   hypersparse triangular solves, presolve with full primal, dual and basis
   postsolve, power-of-two scaling, a Mehrotra barrier with Gondzio correctors
   and crossover, and PDLP, raced concurrently.
5. MSRV 1.88, below the 1.100.0 which `sbmlsim-core` pins.

The risk, recorded so that it is not forgotten: the repository was created on
2026-11-06 and the crate was first published on 2026-12-03, version 0.4.0, with
282 commits, one author, one star and Linux-only continuous integration. Its own
benchmarks are reproducible and clean (Netlib 93 of 93, shifted geometric mean
0.049 s; the large set 28 of 29 at 1.828 s) but they are measured against
published optima and **not against another solver**, so its speed relative to
HiGHS is unknown. Its test suite is unusually serious on paper: property tests,
Karush-Kuhn-Tucker certificates on random and badly scaled problems,
brute-force enumeration of random mixed-integer problems, presolve on and off
equivalence over thousands of random models, independent VIPR verification, and
TLA+ trace conformance for the parallel branch and bound. Nobody outside the
project has used it in anger.

**This is a decision taken with open eyes, and the mitigation is the spike in
stage 0**: before any crate is laid out, `feasible` solves `e_coli_core` and
`iJO1366` and is checked against cobrapy and against HiGHS for value, timing and
behaviour on the infeasible model. If it fails that, the design holds and only
this section changes.

The spike as run narrowed that: `e_coli_core` only, against cobrapy only. The
reasoning is in the stage 0 section itself - nothing genome-scale belongs in the
spike or in everyday work, and HiGHS cannot run in the browser, so a HiGHS
column would compare `feasible` against a solver this design has already ruled
out rather than against the one it must replace. `iJO1366` stays where the
release section puts it, at release time. The risk accepted by not running it in
the spike is that `feasible` is fast and correct at 95 reactions and is neither
at 2583; `crates/lp` is the hedge, and `iJO1366` is the first thing stage 2
measures once the crate exists.

`feasible` is used directly, not through [`good_lp`](https://github.com/rust-or/good_lp):
`good_lp` consumes the model on `solve()` and documents no warm start, which
would throw away the one property that makes a Rust flux variability analysis
worth writing.

**A solver abstraction is deliberately not built in the first step.** The
conversation asked for the `feasible` based solver and nothing else. The
algorithms are written against a small internal `Lp` type which owns the
`feasible` model, so a second backend behind a feature flag stays possible
later, but no trait, no feature and no second code path is written now.

## Determinism

A witness which gives a different answer on the second run is not a witness.
`fbc_curation` already has this problem: #110 found HiGHS non-deterministic on
`iYO844`, where the same flux variability subproblem failed in one run and
succeeded in the next.

Builder's call: `fbc-core` is configured for reproducibility over raw speed.
One algorithm, selected explicitly through `Options::method`; no concurrent
racing of barrier, PDLP and simplex; a fixed thread count rather than "all
cores"; the same settings on `wasm32`, which is single-threaded anyway, so that
the browser and the native library agree. A test runs a model ten times and
asserts bit-identical output.

The spike corrected which algorithm that is. `feasible` 0.4 has no `Method::Dual`:
its methods are `Auto`, `Primal`, `Barrier` and `Pdlp`, and `Auto` is documented
as "dual simplex when the start basis is dual feasible, primal otherwise". Since
every call after the wild type is warm started from a basis, `Auto` is the dual
simplex in the loops that matter, and it is what the spike pinned. `Primal` is
the alternative if a model ever needs the algorithm fixed regardless of the
basis. Ten runs were bit identical under `Auto` with one thread and no racing,
native and in `wasm32` alike.

If a model is only tractable with the barrier or with racing, that is an
explicit, non-default option on the API and it is not what FROG uses.

## The benchmark: everything, very light

The benchmark covers every algorithm and runs in milliseconds, so that it can be
part of the normal edit-and-check loop and of continuous integration rather than
something done occasionally. Full genome-scale runs are not part of it.

Why this matters here and not only for convenience: regenerating the example
FROG archives of `fbc_curation` with cameo was measured on 2026-12-07 at over 35
minutes of CPU for `iJR904` alone, without finishing, against 4.4 seconds for
all three `e_coli_core` variants. A benchmark nobody can afford to run is a
benchmark nobody runs.

**Default model:** `e_coli_core`, 95 reactions and 137 gene products.

**Subsets, fixed and deterministic** so that two runs and two machines compare:

| Algorithm | Subset | cobrapy cold | cobrapy warm | fbc-core warm | in `wasm32` |
|---|---|---|---|---|---|
| Flux balance analysis | every objective of the model | 1.0 ms | 0.45 ms | 0.78 ms | 1.47 ms |
| Flux variability analysis | the first 10 reactions by sorted identifier | 51.8 ms | 2.84 ms | 3.75 ms | 8.62 ms |
| Single reaction deletion | the same 10 reactions | 1.8 ms | 1.61 ms | 0.91 ms | 2.17 ms |
| Single gene deletion | the first 8 gene products by sorted identifier, plus `G_b2276` and `G_b0008` | 1.6 ms | 1.52 ms | 0.83 ms | 2.03 ms |
| **Light subset total** | | **56.1 ms** | **6.51 ms** | **6.27 ms** | **14.3 ms** |

Both cobrapy columns are the same work on the same machine, measured on
2026-12-07 with `processes=1`: cold is the first call of each helper, warm is the
best of five. The difference is cobrapy building state it then keeps, and it is
almost all in flux variability. Warm is the honest comparison, and it is the one
the spike was held to. The `fbc-core` columns are the stage 0 spike, best of
five, warm started from the basis of the wild type; `wasm32` is the same build
run under wasmtime, giving bit-identical values at 2.3x the time.

The two named gene products are not decoration. `G_b2276` is one subunit of the
NADH dehydrogenase complex, joined by `and`, so knocking it out must knock out
`R_NADH16`. `G_b0008` has the isozyme `talA`, joined by `or`, so knocking it out
must change nothing. Those two cases are where cameo was silently wrong for
years, and a benchmark which exercises the gene deletion path without them would
have been green throughout.

**Also in the light run, because coverage matters more than size:** the
infeasible variant (`R_ATPM` lower bound 500), the two-objective variant, and
the gene-free variant, all three built in `tests/conftest.py` of
`fbc_curation` today. Each is one flux balance analysis, so they cost almost
nothing and they cover the status mapping, the per-objective reporting and the
empty-table case.

**A `--full` mode exists and is opt-in**: every reaction and every gene of
`iJR904` and `iJO1366`. It is for release time and for the headline numbers, and
no everyday workflow depends on it.

## Architecture

### Stage 0: the spike (throwaway)

A scratch Rust binary outside both repositories which builds the flux balance
analysis linear program for `e_coli_core` and `iJO1366` from hand-extracted
stoichiometry and solves it with `feasible`. The spike is deleted; what it
teaches comes back into this document.

It runs the light subset defined below, on `e_coli_core` only, and it passes
when all four hold:

1. the objective value matches cobrapy to `1e-9` relative, and every value of
   the light subset matches cobrapy within the FROG tolerance;
2. the light subset runs in **under what cobrapy with GLPK takes for the same
   work warm**, which the spike measured at 6.51 ms rather than the 26.1 ms
   first recorded here - see the corrected table of the benchmark section, and
   the result below for why the first figure was a cold measurement. Parity is
   the floor, not the target;
3. the infeasible `e_coli_core` variant of `tests/conftest.py` comes back
   infeasible with a Farkas certificate, not with a tolerance verdict;
4. ten consecutive runs give bit-identical output under the determinism settings
   above.

Nothing genome-scale is measured in the spike or in everyday work. `iJO1366` and
`iJR904` appear once, at release time.

**If it fails, no stage proceeds and we talk.** The browser is not negotiable, so
HiGHS is not a fallback: the options are a slower pure-Rust solver, a narrower
first step, or waiting for `feasible` to mature. Stages 1 and 2 do not start
before the spike result, and `crates/lp` keeps the `feasible` calls in one
module, which is the only hedge taken.

#### The result: it passes

Run on 2026-12-07 against `feasible` 0.4.0 and cobrapy 0.29.1 with GLPK, on
`e_coli_core` read through the `sbmlsim-sbml` 0.73.0 reader of stage 1 rather
than from hand-extracted stoichiometry, which stage 1 landing first made
unnecessary. All four criteria hold.

| Criterion | Result |
|---|---|
| 1. values match cobrapy | objective to 3.8e-16 relative; flux variability to 1.8e-12, reaction deletion to 1.3e-14, gene deletion to 1.1e-15 absolute; no outcome disagrees about feasibility |
| 2. the light subset is fast enough | 6.27 ms warm against cobrapy's 6.51 ms: parity |
| 3. infeasible comes back certified | `Outcome::Infeasible` from the float solve, and `ExactOutcome::Infeasible` from `solve_exact` with a Farkas certificate of 73 multipliers, 56 of them non-zero |
| 4. ten runs are bit identical | one distinct output over ten runs, native and in `wasm32` |

**The browser requirement is met, and more strongly than asked.** The whole
stack - the reader, `feasible`, and the `exact` feature with its rational
arithmetic - builds for `wasm32-unknown-unknown` and for `wasm32-wasip1`
without a shim. Run under wasmtime, the `wasm32` build gives output **bit for
bit identical** to the native build: the same objective, the same flux
variability bounds, the same deletion values, the same Farkas certificate. A
witness in the browser is therefore the same witness as the one on the command
line, not an approximation of it. It costs 2.3x the time: 14.3 ms warm against
6.27 ms native.

**Warm starting is what buys parity, and it is worth 4.4x.** Cold, with every
solve started from scratch, the light subset takes 27.75 ms; warm started from
the basis of the wild type it takes 6.27 ms. The gain is in the loops, as
expected, but not only in the one the design named - flux variability went 13.22
to 3.75 ms, reaction deletion 7.18 to 0.91 ms, gene deletion 6.60 to 0.83 ms.

Four corrections to this document came out of the spike.

**The cobrapy baseline of the benchmark section was a cold measurement.** The
26.1 ms it records is what cobrapy costs on the first call of each helper, when
it is building state it then keeps; the fifth call costs 6.5 ms. The table of
the benchmark section now carries both. Two consequences: the real target is
6.5 ms rather than 26.1 ms, four times tighter, and the design's reasoning that
"almost all of cobrapy's time is the ten flux variability reactions, which is
exactly the loop warm starting should win" does not hold warm, where flux
variability is 2.8 ms of the 6.5 and the two deletion loops together are 3.1 ms.
Parity was reached anyway, by warm starting all three loops rather than one.

**A Farkas certificate needs the `exact` feature and `solve_exact`.** The
`Outcome::Infeasible` of the ordinary `solve` is a unit variant carrying
nothing. `Model::solve_exact` returns `ExactOutcome::Infeasible` wrapping an
`InfeasibilityCertificate` whose `farkas()` gives the row multipliers as
`BigRational`. So criterion 3 is met, but by a second API and a second solve,
not as a by-product of the first: `crates/lp` exposes both, and a FROG
`infeasible` status is certified by the exact path.

**`feasible` 0.4 cannot remove a constraint.** There is no `remove_constr`. A
row is retired by setting its bounds to the whole line with
`set_constr_bounds`, which is how flux variability holds the objective at its
optimum and then lets it go. The objective row is added once at build time and
reused, rather than added and dropped per analysis.

**cobrapy strips the `R_` and `G_` prefixes** that the SBML document carries, so
its reaction and gene ids are `ACALD` and `b2276` where the document and this
engine say `R_ACALD` and `G_b2276`. Stage 3 maps between them when it compares;
the design's own named genes, `G_b2276` and `G_b0008`, are `b2276` and `b0008`
to cobrapy. Both behaved as the benchmark section predicts: knocking out
`G_b2276`, one subunit of an `and`, drops growth from 0.8739 to 0.2117, and
knocking out `G_b0008`, one isozyme of an `or`, leaves it at 0.8739.

**The risk that remains is the crate's youth**, not its correctness. `feasible`
0.4.0 had 31 downloads in all when the spike ran, and a solver this young will
have bugs that a model outside `e_coli_core` finds. That is the risk
`crates/lp` is a hedge against, and it is now the only open one: nothing about
the API or the numbers argues against proceeding.

The spike itself is deleted, as planned.

### Stage 1: `fbc` in `sbmlsim-core`

`crates/sbml` of `sbmlsim-core` gains typed `fbc` support. Today it drops the
package: a package with `required="false"` is ignored, and `fbc` is normally
`required="false"` (`fbc:required="false"` and `fbc:strict="true"` in
`e_coli_core.xml`). The lossless `crates/reader` does keep `fbc` elements, but
only as untyped extension trees.

Added to `sbmlsim_sbml::Model`:

- `objectives: Vec<Objective>` with `id`, `kind` (maximize or minimize) and
  `flux_objectives: Vec<FluxObjective>` of `reaction` and `coefficient`;
  `active_objective: Option<String>`.
- `gene_products: Vec<GeneProduct>` with `id`, `label`, `name`.
- `strict: bool` from `fbc:strict`.
- On `Reaction`: `lower_flux_bound: Option<String>` and
  `upper_flux_bound: Option<String>`, the parameter identifiers, and
  `gene_product_association: Option<Gpr>`.
- `Gpr` as a tree of `And(Vec<Gpr>)`, `Or(Vec<Gpr>)` and `Ref(String)`,
  which is what `e_coli_core.xml` contains.

Every one of these is an **additive** change to plain-data structs with `Vec`
fields, and the ODE path must be unaffected: a consumer which does not read the
new fields sees no difference, and the SBML Test Suite jobs already in
`sbmlsim-core` CI are the guard on that. The one behavioural change is that
`fbc` stops being discarded, which no ODE consumer observes.

Flux bounds stay parameter references at this level; resolving them against
`Model::parameters` is the job of `fbc-core`, which knows what a default bound
means. `fbc` Version 3 `keyValuePair` and user-defined constraints are read if
present and otherwise ignored; a quadratic objective is an error in `fbc-core`,
not in the reader.

This is published as `sbmlsim-sbml`, and it is a change which stands on its own:
it turns the published crate into a general SBML reader rather than an
ODE-specialised one. `sbmlsim-sbml` is the only crate of the workspace with
`publish = true` and it is on crates.io at 0.68.0 while the workspace is at
0.70.2, so stage 1 ends with a republish. That lag is the cost of approach B:
`fbc-core` can only use what has been published.

### Stage 2: the `fbc-core` workspace

A new repository, `matthiaskoenig/fbc-core`, MIT, laid out like
`sbmlsim-core`:

- `crates/model` - the FBC model: identifiers, the stoichiometry in compressed
  sparse column form, resolved flux bounds, objectives, gene products and
  gene-protein-reaction trees, built from `sbmlsim_sbml::Model`. Flux bound
  resolution, `strict` checking, and refusal of a model with an `fbc` plugin and
  no objective live here.
- `crates/lp` - the thin layer over `feasible`: build the flux balance linear
  program from the model, change one bound, change the objective, re-solve with
  the previous basis, read fluxes, reduced costs, duals and the status with its
  certificate.
- `crates/algorithms` - flux balance analysis, flux variability analysis,
  single reaction deletion, single gene deletion, gene-protein-reaction
  evaluation. One file per algorithm.
- `crates/frog` - the FROG report: the four tables as plain data, serialised to
  the shapes `fbc_curation` expects. No file writing, no COMBINE archive; that
  stays in Python.
- `crates/cli` - `fbc-core` on the command line, so the engine is usable without
  Python.
- `crates/python` - pyo3, abi3, maturin, following `crates/python` of
  `sbmlsim-core`: one `#[pyfunction]` module per algorithm, published as
  `fbc_core`.
- `crates/wasm` - the `extern "C"` and JSON-through-module-memory pattern of
  `crates/wasm` of `sbmlsim-core`, with a `js/*.mjs` wrapper, so that the
  algorithms run in the browser and in `slidesim`.

The split exists so that `crates/algorithms` has no idea how it is being called
and `crates/model` has no idea what solves it.

### The algorithms

All four take a model and an objective identifier, because the FROG
specification asks for an entry per objective of the model.

**Flux balance analysis.** Maximise or minimise the flux objective subject to
`S v = 0` and `lb <= v <= ub`. Returns the objective value, the flux vector, and
the status with a certificate when it is not optimal.

**Flux variability analysis.** Fix the objective at `fraction_of_optimum` times
its optimum as an extra constraint, then minimise and maximise each reaction in
turn, **each re-solve warm-started from the basis of the previous one**. The
reference flux reported per reaction is its flux in the optimal solution, which
is what the specification asks for and what cobrapy and cameo both got wrong
until #110. A failed subproblem is a missing value for that direction only; the
status is optimal if either direction solved.

**Single reaction deletion.** For each reaction, set both bounds to zero,
re-solve warm-started, restore. `N` re-solves.

**Single gene deletion.** For each gene product, find the reactions whose
gene-protein-reaction association evaluates to false once that gene is knocked
out, set their bounds to zero, re-solve warm-started, restore. The
gene-protein-reaction evaluation is three-valued over the `And`/`Or`/`Ref` tree
and is its own unit-tested function, because this is exactly where cameo was
wrong: a reaction with `or` over two genes must survive the loss of one
(`G_b0008`, which has the isozyme `talA`), and a reaction with `and` over
subunits must not (`G_b2276`, a subunit of the NADH dehydrogenase complex).
`tests/test_gene_deletion.py` of `fbc_curation` already encodes both; the Rust
tests mirror them.

### Solver outcomes, FROG statuses and edge cases

The FROG `StatusCode` has two values, `optimal` and `infeasible`, and a missing
numeric value is an empty field. That is fixed by the specification and by
`fbc_curation`, so the mapping is forced:

- optimal, certificate not needed: `optimal` with the value.
- certified infeasible or unbounded: `infeasible`, empty value, and the
  certificate goes to the log and to the `fbc-core` API, not into the report.
- anything else - iteration limit, time limit, numerical trouble, a certificate
  which does not verify: `infeasible` in the report, with the real outcome
  logged at error level. #110 left non-optimal statuses as a known limitation
  for exactly this reason; `fbc-core` does not invent a third status.
- a failed flux variability direction is a missing value **for that direction
  only**, and the row's status is `optimal` if either direction solved. This is
  the "compound termination status" rule of the specification, and getting it
  wrong in both backends is what #110 had to fix.
- a deletion which makes the model infeasible is `infeasible` with an empty
  value, not zero.

Model cases, answered from the FROG specification and from the existing test
models rather than left to guesswork:

- **No flux bound on a reaction.** With `fbc:strict="true"` every reaction must
  carry both bounds, so a missing bound is an error, not a default.
  `e_coli_core.xml` references the parameters `cobra_default_lb`,
  `cobra_default_ub` and `cobra_0_bound`; resolving a bound means looking the
  parameter up, and a bound which names a non-existent or non-constant parameter
  is an error.
- **A model with no gene products.** The gene deletion table is empty and the
  header row is still written. `e_coli_core_no_genes.xml` and
  `test_report_tsv_header_no_genes` already pin this.
- **A gene product in no association.** It is essential for no reaction, so its
  deletion knocks out nothing and the value equals the wild type. This matches
  what `Curator._knockout_reactions_for_genes` returns today.
- **`fbc:strict="false"`.** Read and reported, and the flux analyses still run;
  a non-strict model may carry bounds which are not constant parameters, and
  those are an error for the analysis.
- **`fbc` Version 1.** Builder's call: read through the same typed path where
  the constructs coincide, and refuse a model whose objectives cannot be
  recovered, with a clear error. The Python path reaches V1 models through
  libsbml up-conversion today, and `_read_objective_information` already has a
  branch for a model without an `fbc` plugin.
- **A quadratic objective, or `fbc` V3 user-defined constraints.** Read if
  present, refused for the flux analyses in the first step.

### Stage 3: `fbc_curation` drops cameo

The cameo footprint is small and contained:

- delete `src/fbc_curation/cameo/` (four vendored files) and
  `src/fbc_curation/curator/cameo_curator.py`;
- add `src/fbc_curation/curator/fbccore_curator.py`, a `CuratorFbcCore(Curator)`
  which calls `fbc_core` and fills the same `Frog*` models. It implements the
  existing interface - `read_model`, `set_metadata`, `objectives`, `fva`,
  `gene_deletions`, `reaction_deletions` - so `Curator.run` and everything above
  it is untouched;
- `worker.py`: the curator list becomes `["cobrapy", "fbccore"]` in the loop at
  line 84 and in `_frog_for_sbml`;
- `metadata.json` `software` gains an `fbc_core` entry with the crate version,
  and `solver` reports `feasible` with its version;
- tests: `tests/test_gene_deletion.py`, `tests/test_report.py` and
  `tests/test_examples.py` swap `CuratorCameo` for `CuratorFbcCore`, keeping
  every assertion, so the new backend has to pass the tests the old one passed;
- `benchmark/scripts/run_fbc_curation.py` and the sample output in `README.md`
  and `docs/README.md` follow;
- `fbc_core` becomes a dependency of `fbc_curation`, and the example FROG
  archives are regenerated.

The FROG report format does not change. The `frog_id` of the second backend
changes from `cameo` to `fbccore`, which is a label inside the archive, not a
format change.

## Release and delivery

Builder's calls, so that the stages are not blocked on each other:

- During development `fbc-core` depends on `sbmlsim-sbml` by path or git, and
  `fbc_curation` depends on `fbc_core` by path. Neither stage **merges** on such
  a dependency.
- Stage 1 ends with a `sbmlsim-core` release off `develop` - `release/x.y.z`, a
  `release-notes/x.y.z.md`, the tag, and `cargo publish -p sbmlsim-sbml`.
- `fbc_core` goes to PyPI as a maturin abi3 wheel for manylinux, macOS (both
  architectures) and Windows, following `crates/python` and `pyproject.toml` of
  `sbmlsim-core`. `fbc-core` has no C dependency, so the wheel matrix is simple.
- Stage 3 merges only after the first `fbc_core` release is on PyPI, because
  `fbc_curation` CI has to be able to install it. This also means
  `fbc_curation` can keep cameo until the moment it is replaced, and the two
  never coexist in a release.

## What success looks like

- `fbc-core` and cobrapy are "FROG reproducible" under
  `FrogComparison.compare_reports` on all eight models of the #110 test set,
  including the infeasible, two-objective and gene-free variants of
  `e_coli_core`.
- The gene deletion regression of #108 cannot recur: a test asserts
  `G_b2276 < 0.5` and `G_b0008` equals the wild type.
- The light benchmark is faster than the 26.1 ms cobrapy baseline, and it runs
  on every commit. The genome-scale number is a release-time measurement, not a
  development gate.
- `cargo test`, `clippy -D warnings` and the `wasm32` build are green, and the
  Python wheel and the browser demo both run `e_coli_core`.
- The browser demo runs the whole light benchmark client-side, with no network
  call after the page and the module have loaded. This is the requirement, so it
  is a test, not a demo: if it cannot run in the page, the step is not done.
- `src/fbc_curation` contains no cameo.

## What is left to the builder

- The internal shape of `crates/lp`: whether a bound change goes through a
  handle type or through indices, and how the basis is carried between
  re-solves. Keep it small, and keep `feasible` out of `crates/algorithms`.
- Whether flux variability analysis parallelises over reactions natively. Warm
  starting is sequential by nature, so the obvious form is chunks of reactions,
  one warm-started solver per thread. Do not build it until the light benchmark
  says the sequential version is the bottleneck, and keep the single-threaded
  path, because `wasm32` is the requirement and it has no threads.
- The exact JSON contract between Python and Rust. Follow `crates/abi` of
  `sbmlsim-core`; a versioned shape per algorithm.
- Tolerances. The FROG specification's `1e-6 + 1e-4 max(|a|,|b|)` governs the
  comparison, not the solver; pick solver tolerances that make that comparison
  hold and write down which ones.
- Whether `fbc-core` emits the Farkas certificate into the FROG report. The
  specification has no field for it, so for now it belongs in the log and in the
  `fbc-core` API, not in `metadata.json`. Raising a field for it with the
  specification authors is a separate conversation.
- `fbc` Version 3 user-defined constraints: read and refused for the flux
  analyses in the first step. Revisit when a model needs them.

## Questions from the conversation, and their answers

All three are answered. The answers bind; where one contradicts an earlier
section of this document, the answer is what holds.

1. **Its own repository.** `matthiaskoenig/fbc-core` exists as of 2026-12-07,
   MIT, public, with `develop` as its default branch, as the family's other
   repositories are. Stage 2a, the engine, is merged into it.
2. **The `frog_id` of the second backend is `fbc-core`**, not `fbccore` and not
   `cameo`. Answered 2026-12-07. Every `fbccore` spelling elsewhere in this
   document - in the Stage 3 file list, in the curator list of `worker.py`, and
   in the sentence about the report format - is superseded by `fbc-core`. The
   Python module and distribution names stay `fbc_core`, since a hyphen is not
   legal in a Python identifier; it is the label inside the archive that reads
   `fbc-core`.
3. **The exact rational mode is an alternative mode**, answered 2026-12-07, and
   so it arrives earlier than this document planned: it is Task 1 of the stage 2b
   plan rather than later work. It is opt-in per call and never the default,
   because the float mode is what FROG reports today and what the comparison
   against cobrapy is against. `feasible` 0.4.0 carries everything needed -
   `ExactOutcome::Optimal(ExactSolution)` with `objective() -> &BigRational` and
   `values()`, and an `Unbounded` variant that certifies unboundedness where the
   float path reports it with nothing attached. The FROG tables keep exactly the
   shape `frog.py` fixes; what the mode changes is that their numbers are the
   correctly rounded value of the true optimum and identical on every platform,
   which is the reproducibility issue #110 was about. The rational itself is
   reported in one added field, `exact_objective`, as a
   `"numerator/denominator"` string, JSON having no rational type.
