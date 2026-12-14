# fbc-core Stage 2a: the engine

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new Rust workspace, `matthiaskoenig/fbc-core`, whose engine reads an SBML `fbc` model through `sbmlsim-sbml` and produces every number a FROG report needs - flux balance analysis, flux variability analysis, single reaction deletion, single gene deletion - matching cobrapy and running in the browser.

**Architecture:** Four crates with one direction of dependency. `crates/model` turns `sbmlsim_sbml::Model` into a solver-ready problem (identifiers, stoichiometry in compressed sparse column form, resolved flux bounds, gene-protein-reaction trees) and knows nothing about what solves it. `crates/lp` is the only place `feasible` is named: build the linear program, change one bound, change the objective, re-solve from the previous basis, read the status with its certificate. `crates/algorithms` has no idea how it is called. `crates/frog` turns results into the four tables as plain data, with no file writing.

**Tech Stack:** Rust edition 2024, toolchain 1.100.0; `sbmlsim-sbml` 0.73 (crates.io); `feasible` 0.4 with the `exact` feature; `serde` and `serde_json`; `criterion` for the benchmark.

**Spec:** `docs/superpowers/specs/2026-12-07-fbc-core-design.md` (this repository). Read its Stage 2, "The algorithms", "Solver outcomes, FROG statuses and edge cases", Determinism and benchmark sections, and the Stage 0 result, which corrects four things the earlier text said.

**Scope:** This is plan 2a of two. It ends with a working engine, exercised by `cargo test` and by the light benchmark. Plan 2b adds `crates/cli`, `crates/python`, `crates/wasm`, the `js/*.mjs` wrapper and the browser demo test, which is where the browser requirement is *proven*; this plan only keeps the path open by building for `wasm32` in CI.

## Global Constraints

- MIT license. A GPL dependency is excluded: no GLPK, no `kair`.
- **The browser is a hard requirement, not a preference.** Everything in the core path must build for `wasm32-unknown-unknown`. No C or C++ dependency anywhere in this workspace.
- Edition 2024, toolchain 1.100.0, shared workspace version, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo fmt --check`, a per-crate `wasm32-wasip1` lint step in CI.
- Determinism over raw speed: `Method::Auto`, `threads(1)`, `concurrent(false)`, the same settings on `wasm32`. `feasible` 0.4 has no `Method::Dual`; `Auto` is dual simplex once a start basis is given.
- `feasible` 0.4 has no `remove_constr`. A row is retired by `set_constr_bounds(c, (f64::NEG_INFINITY, f64::INFINITY))`.
- A Farkas certificate comes only from `Model::solve_exact` (the `exact` feature), never from `solve`.
- The FROG `StatusCode` has exactly two values, `optimal` and `infeasible`. No third status is invented. A missing numeric value is `None`.
- `fbc-core` produces numbers, not file formats. No COMBINE archive, no TSV writing, no `metadata.json`.
- Never add agent attribution to a commit message, a pull request body, a comment or a document.

## Review Focus

Five conditions the spec implies that no task's own happy path exercises, most likely to bite first:

1. **A resolved lower bound above the upper bound.** The parameters a reaction names can resolve to `lb > ub`, which makes the problem infeasible for a reason that is the model's, not the biology's. A person expects a named model error, not a bare `infeasible`. Pinned in Task 1.
2. **`fraction_of_optimum` against a minimised objective.** Holding the objective at a fraction of its optimum is `>= fraction * z` for a maximised objective and `<= fraction * z` for a minimised one. Getting the sign wrong gives plausible, wrong bounds. Pinned in Task 6.
3. **The same species twice in one reaction's reactants or products.** Its stoichiometric coefficients must sum, not overwrite, or the column is silently wrong. Pinned in Task 2.
4. **A reaction naming a species that `listOfSpecies` does not declare.** The row does not exist, so the constraint cannot be built; a person expects a refusal naming the species, not a dropped row and a quietly different model. Pinned in Task 2.
5. **Gene deletion keyed by `fbc:id` against `fbc:label`.** A `geneProduct` has both and they differ (`G_b0008` against `b0008`); keying the knockout on the wrong one knocks out nothing and every gene deletion returns the wild type, which is exactly the shape of issue #108. Pinned in Task 3.

---

## File Structure

| File | Responsibility |
|---|---|
| `Cargo.toml` | workspace: members, `[workspace.package]`, `[workspace.dependencies]` |
| `rust-toolchain.toml` | pins 1.100.0 |
| `.github/workflows/ci.yml` | fmt, clippy, test, `wasm32-wasip1` clippy and test, `wasm32-unknown-unknown` build |
| `crates/model/src/lib.rs` | `FbcModel`, `from_sbml`, the error type |
| `crates/model/src/bounds.rs` | flux bound resolution against parameters, `strict` checking |
| `crates/model/src/stoichiometry.rs` | compressed sparse column matrix |
| `crates/model/src/gpr.rs` | gene-protein-reaction evaluation |
| `crates/lp/src/lib.rs` | `Lp` over `feasible`: build, bounds, objective, warm-started re-solve, status |
| `crates/algorithms/src/fba.rs` | flux balance analysis |
| `crates/algorithms/src/fva.rs` | flux variability analysis |
| `crates/algorithms/src/deletion.rs` | single reaction and single gene deletion |
| `crates/frog/src/lib.rs` | the four tables as plain data, the status mapping |
| `benches/light.rs` | the light subset of the benchmark section |
| `tests/data/e_coli_core.xml` | the model, copied from `fbc_curation` |

---

### Task 1: The workspace and the FBC model

**Files:**
- Create: `Cargo.toml`, `rust-toolchain.toml`, `LICENSE`, `README.md`, `.gitignore`, `.github/workflows/ci.yml`
- Create: `crates/model/Cargo.toml`, `crates/model/src/lib.rs`, `crates/model/src/bounds.rs`
- Create: `crates/model/tests/model.rs`, `crates/model/tests/data/e_coli_core.xml` (copy of `src/fbc_curation/resources/examples/models/e_coli_core.xml` from this repository)

**Interfaces:**
- Consumes: `sbmlsim_sbml::{read, Model, Fbc, Gpr, Objective, ObjectiveKind}` from `sbmlsim-sbml` 0.73.
- Produces:
  - `pub struct FbcModel { pub reactions: Vec<String>, pub species: Vec<String>, pub lower: Vec<f64>, pub upper: Vec<f64>, pub objectives: Vec<FbcObjective>, pub active_objective: usize, pub gene_products: Vec<GeneProduct>, pub associations: Vec<Option<Gpr>>, pub strict: bool }` - `lower`, `upper` and `associations` are indexed like `reactions`
  - `pub struct FbcObjective { pub id: String, pub maximize: bool, pub terms: Vec<(usize, f64)> }` - the `usize` is a reaction index
  - `pub struct GeneProduct { pub id: String, pub label: String }`
  - `pub fn FbcModel::from_sbml(model: &sbmlsim_sbml::Model) -> Result<FbcModel, ModelError>`
  - `pub fn FbcModel::reaction_index(&self, id: &str) -> Option<usize>`
  - `pub enum ModelError` with variants `NoFbc`, `NoObjective`, `UnknownActiveObjective(String)`, `MissingBound { reaction: String }`, `UnknownBoundParameter { reaction: String, parameter: String }`, `NonConstantBoundParameter { reaction: String, parameter: String }`, `NonFiniteBound { reaction: String, parameter: String }`, `EmptyBoundRange { reaction: String, lower: f64, upper: f64 }`, `UnknownSpecies { reaction: String, species: String }`, `UnknownObjectiveReaction { objective: String, reaction: String }`, `QuadraticObjective { objective: String }`, `UserDefinedConstraints`, `Read(sbmlsim_sbml::ReadError)`

- [ ] **Step 1: Write the failing tests** in `crates/model/tests/model.rs`

```rust
#[test]
fn e_coli_core_resolves_its_bounds_from_parameters() {
    let m = ecoli();
    let i = m.reaction_index("R_ATPM").unwrap();
    assert_eq!((m.lower[i], m.upper[i]), (8.39, 1000.0));
    assert_eq!(m.reactions.len(), 95);
    assert_eq!(m.gene_products.len(), 137);
    assert!(m.strict);
}

#[test]
fn the_active_objective_is_the_one_the_model_names() {
    let m = ecoli();
    assert_eq!(m.objectives[m.active_objective].id, "obj");
    assert!(m.objectives[m.active_objective].maximize);
    let (r, c) = m.objectives[m.active_objective].terms[0];
    assert_eq!((m.reactions[r].as_str(), c), ("R_BIOMASS_Ecoli_core_w_GAM", 1.0));
}

#[test]
fn a_bound_naming_no_parameter_is_refused() { /* ModelError::UnknownBoundParameter */ }

#[test]
fn a_bound_naming_a_non_constant_parameter_is_refused() { /* ModelError::NonConstantBoundParameter */ }

#[test]
fn a_reaction_without_both_bounds_under_strict_is_refused() { /* ModelError::MissingBound */ }

#[test]
fn a_model_with_fbc_and_no_objective_is_refused() { /* ModelError::NoObjective */ }

#[test]
fn a_lower_bound_above_the_upper_bound_is_refused() {
    // Review Focus 1: a named model error, not a bare infeasible
    let err = from_str(&with_bounds("R_ATPM", 10.0, 5.0)).unwrap_err();
    assert!(matches!(err, ModelError::EmptyBoundRange { lower: 10.0, upper: 5.0, .. }));
}

#[test]
fn a_non_finite_bound_is_refused() { /* nan and inf both give NonFiniteBound */ }

#[test]
fn a_quadratic_flux_objective_is_refused() {
    // the reader gives VariableType::Quadratic; the flux analyses are linear, so the model is
    // read and the analysis refused, per the spec's "read if present, refused in the first step"
    assert!(matches!(from_str(QUADRATIC_OBJECTIVE).unwrap_err(),
        ModelError::QuadraticObjective { objective } if objective == "obj"));
}

#[test]
fn a_model_with_user_defined_constraints_is_refused() {
    // fbc V3 listOfUserDefinedConstraints: the reader sets has_user_defined_constraints
    assert!(matches!(from_str(USER_DEFINED_CONSTRAINT).unwrap_err(),
        ModelError::UserDefinedConstraints));
}

#[test]
fn an_fbc_version_1_model_is_read_where_the_constructs_coincide() {
    // V1 has listOfFluxBounds rather than bounds on the reaction, which the reader refuses
    // outright; what must hold is that the refusal names the construct, so a person reading
    // the error knows to up-convert rather than guessing the model is malformed
    let err = from_str(FBC_V1).unwrap_err();
    assert!(err.to_string().contains("fbc"), "{err}");
}
```

Write the helpers `ecoli()` (reads `tests/data/e_coli_core.xml` through `sbmlsim_sbml::read` and `FbcModel::from_sbml`), `from_str(&str)`, and `with_bounds(reaction, lower, upper)` (an inline minimal `fbc` document with one reaction and two parameters) in the same file.

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-model`
Expected: the crate does not build - `FbcModel` is not defined.

- [ ] **Step 3: Scaffold the workspace**

Root `Cargo.toml` with `[workspace]`, `resolver = "3"`, `members = ["crates/model"]`, `[workspace.package]` carrying `version = "0.1.0"`, `edition = "2024"`, `license = "MIT"`, `authors = ["Matthias König"]`, `repository = "https://github.com/matthiaskoenig/fbc-core"`, and `[workspace.dependencies]` pinning `sbmlsim-sbml = "0.73"`, `feasible = { version = "0.4", features = ["exact"] }`, `serde = { version = "1", features = ["derive"] }`, `serde_json = "1"`, `thiserror = "2"`. `rust-toolchain.toml` pins `channel = "1.100.0"` with the `wasm32-unknown-unknown` and `wasm32-wasip1` targets. Crate names are `fbc-core-model`, `fbc-core-lp`, `fbc-core-algorithms`, `fbc-core-frog`; the workspace is added to each later task's `members`.

- [ ] **Step 4: Implement `FbcModel::from_sbml` and bound resolution**

`ModelError` derives `thiserror::Error`. Bound resolution: a reaction's `lower_flux_bound` and `upper_flux_bound` name parameters; look each up in `model.parameters`, require `constant == true` and a finite `value`, and refuse per the error variants above. Under `strict` a reaction missing either bound is `MissingBound`; with `strict == false` a missing bound is `f64::NEG_INFINITY` or `f64::INFINITY` respectively, since the analysis can still run. A flux objective whose `variable_type` is `Quadratic` is `QuadraticObjective`, and a model whose `has_user_defined_constraints` is set is `UserDefinedConstraints`: both are read by the reader and refused here, which is where "read if present, refused for the flux analyses in the first step" is enforced. Reaction and species indices come from document order, so two reads of one document give identical indices.

- [ ] **Step 5: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-model`
Expected: 12 passed.

- [ ] **Step 6: Add CI and verify it locally**

`.github/workflows/ci.yml` runs, on push and pull request: `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test --all-features`, `cargo clippy --all-targets --target wasm32-wasip1 -- -D warnings`, `cargo test --target wasm32-wasip1`, and `cargo build --target wasm32-unknown-unknown`.

Run: `cargo fmt --check && cargo clippy --all-targets --all-features -- -D warnings && cargo build --target wasm32-unknown-unknown`
Expected: all three clean.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(model): the workspace and the FBC model with resolved flux bounds"
```

---

### Task 2: The stoichiometry in compressed sparse column form

**Files:**
- Create: `crates/model/src/stoichiometry.rs`
- Modify: `crates/model/src/lib.rs` (add the field and the module)
- Test: `crates/model/tests/stoichiometry.rs`

**Interfaces:**
- Consumes: `FbcModel` from Task 1.
- Produces:
  - `pub struct Stoichiometry { pub columns: Vec<usize>, pub rows: Vec<usize>, pub values: Vec<f64>, pub n_rows: usize }` - compressed sparse column, `columns` of length `reactions.len() + 1`
  - `pub fn Stoichiometry::column(&self, reaction: usize) -> impl Iterator<Item = (usize, f64)> + '_`
  - a new field `pub stoichiometry: Stoichiometry` on `FbcModel`, and `pub species` restricted to the species that carry a row

- [ ] **Step 1: Write the failing tests** in `crates/model/tests/stoichiometry.rs`

```rust
#[test]
fn the_column_of_a_reaction_is_its_stoichiometry() {
    let m = ecoli();
    let i = m.reaction_index("R_PGI").unwrap();
    let mut col: Vec<(String, f64)> = m.stoichiometry.column(i)
        .map(|(r, v)| (m.species[r].clone(), v)).collect();
    col.sort();
    assert_eq!(col, vec![("M_g6p_c".to_string(), -1.0), ("M_f6p_c".to_string(), 1.0)]
        .into_iter().collect::<std::collections::BTreeSet<_>>().into_iter().collect::<Vec<_>>());
}

#[test]
fn a_boundary_species_carries_no_row() {
    // every species with boundary_condition true is absent from `species`
}

#[test]
fn the_same_species_twice_in_one_reaction_sums() {
    // Review Focus 3: 2 A -> B written as two reactant references of A gives -2.0, not -1.0
    let m = from_str(DOUBLED_REACTANT).unwrap();
    let col: Vec<(usize, f64)> = m.stoichiometry.column(0).collect();
    assert_eq!(col.iter().filter(|(r, _)| m.species[*r] == "A").map(|(_, v)| *v).sum::<f64>(), -2.0);
    assert_eq!(col.iter().filter(|(r, _)| m.species[*r] == "A").count(), 1);
}

#[test]
fn a_species_a_reaction_names_but_the_model_does_not_declare_is_refused() {
    // Review Focus 4
    assert!(matches!(from_str(UNDECLARED_SPECIES).unwrap_err(),
        ModelError::UnknownSpecies { species, .. } if species == "M_ghost_c"));
}

#[test]
fn a_species_on_both_sides_cancels_to_its_net_coefficient() {
    // A + B -> A + C leaves A with 0.0; the entry is dropped, not stored as zero
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-model --test stoichiometry`
Expected: FAIL - no field `stoichiometry`.

- [ ] **Step 3: Implement `Stoichiometry`**

Build per reaction: accumulate `species index -> coefficient` in a `BTreeMap`, reactants negative and products positive, `stoichiometry` defaulting to 1.0 when absent, summing duplicates; drop an entry whose sum is exactly 0.0; append in row order so each column is sorted. A species with `boundary_condition == true` carries no row, and a reference to a species the model does not declare is `ModelError::UnknownSpecies`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-model`
Expected: 17 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(model): the stoichiometry in compressed sparse column form"
```

---

### Task 3: Gene-protein-reaction evaluation

**Files:**
- Create: `crates/model/src/gpr.rs`
- Test: `crates/model/tests/gpr.rs`

**Interfaces:**
- Consumes: `sbmlsim_sbml::Gpr`, `FbcModel` from Task 1.
- Produces:
  - `pub fn active(gpr: &Gpr, knocked_out: &str) -> bool` - whether the reaction can still carry flux
  - `pub fn FbcModel::knockouts(&self, gene_id: &str) -> Vec<usize>` - the reaction indices a gene's loss disables
  - `pub fn FbcModel::gene_index(&self, id_or_label: &str) -> Option<usize>`

- [ ] **Step 1: Write the failing tests** in `crates/model/tests/gpr.rs`

```rust
#[test]
fn an_or_survives_the_loss_of_one_branch() {
    // issue #108: G_b0008 has the isozyme talA, so R_TALA survives
    let m = ecoli();
    assert!(!m.knockouts("G_b0008").iter()
        .any(|&i| m.reactions[i] == "R_TALA"));
}

#[test]
fn an_and_does_not_survive_the_loss_of_one_subunit() {
    // G_b2276 is a subunit of the NADH dehydrogenase complex
    let m = ecoli();
    assert!(m.knockouts("G_b2276").iter()
        .any(|&i| m.reactions[i] == "R_NADH16"));
}

#[test]
fn a_reaction_with_no_association_is_never_knocked_out() {
    // the #108 shape: an absent association must not evaluate to false for every gene
    let m = ecoli();
    let free: Vec<usize> = (0..m.reactions.len())
        .filter(|&i| m.associations[i].is_none()).collect();
    assert!(!free.is_empty());
    for g in &m.gene_products {
        for &i in &free { assert!(!m.knockouts(&g.id).contains(&i)); }
    }
}

#[test]
fn a_gene_product_in_no_association_knocks_out_nothing() {
    // declared in listOfGeneProducts, named by no geneProductAssociation
    let m = from_str(GENE_IN_NO_ASSOCIATION).unwrap();
    assert!(m.gene_index("G_spare").is_some());
    assert!(m.knockouts("G_spare").is_empty());
}

#[test]
fn an_unknown_gene_knocks_out_nothing() {
    assert!(ecoli().knockouts("G_not_a_gene").is_empty());
}

#[test]
fn a_gene_is_found_by_its_id_and_by_its_label() {
    // Review Focus 5: `G_b0008` is the fbc:id, `b0008` the fbc:label; both resolve, and
    // knockouts agree, so a caller using cobrapy's stripped ids is not silently a no-op
    let m = ecoli();
    assert_eq!(m.gene_index("G_b0008"), m.gene_index("b0008"));
    assert_eq!(m.knockouts("G_b0008"), m.knockouts("b0008"));
}

#[test]
fn nested_and_inside_or_evaluates_as_written() {
    // (a and b) or c: losing a keeps the reaction through c; losing c keeps it through a and b
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-model --test gpr`
Expected: FAIL - no method `knockouts`.

- [ ] **Step 3: Implement `active`, `knockouts` and `gene_index`**

`active` recurses: `Ref(id)` is `id != knocked_out`, `And` is `all`, `Or` is `any`. `knockouts` resolves the gene through `gene_index` to its `fbc:id`, then collects the indices of reactions whose association is `Some` and whose `active` is false; a reaction with no association is never a knockout. `gene_index` matches `id` first, then `label`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-model`
Expected: 24 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(model): gene-protein-reaction evaluation over and, or and a reference"
```

---

### Task 4: `crates/lp`, the layer over `feasible`

**Files:**
- Create: `crates/lp/Cargo.toml`, `crates/lp/src/lib.rs`
- Modify: `Cargo.toml` (add `crates/lp` to `members`)
- Test: `crates/lp/tests/lp.rs`

**Interfaces:**
- Consumes: `FbcModel`, `Stoichiometry` from Tasks 1 and 2.
- Produces:
  - `pub struct Lp` - owns the `feasible::Model`; `feasible` is named nowhere outside this crate
  - `pub fn Lp::new(model: &FbcModel) -> Lp` - `S v = 0` for every row, variable bounds from `lower`/`upper`, no objective set
  - `pub fn Lp::set_objective(&mut self, terms: &[(usize, f64)], maximize: bool)`
  - `pub fn Lp::set_bounds(&mut self, reaction: usize, bounds: (f64, f64))`
  - `pub fn Lp::hold_objective(&mut self, terms: &[(usize, f64)], bounds: (f64, f64))` - the extra row flux variability needs; called with `(f64::NEG_INFINITY, f64::INFINITY)` to release it, since `feasible` 0.4 cannot remove a row
  - `pub fn Lp::solve(&self, warm: Option<&Basis>) -> Solved`
  - `pub struct Solved { pub status: Status, pub objective: Option<f64>, pub fluxes: Vec<f64>, pub basis: Option<Basis> }`
  - `pub enum Status { Optimal, Infeasible, Unbounded, Other(String) }`
  - `pub fn Lp::certify_infeasible(&self) -> Option<Vec<String>>` - the Farkas multipliers as decimal strings, via `solve_exact`; `None` when the exact solve does not prove infeasibility
  - `pub use feasible::Basis;` - re-exported opaquely so `crates/algorithms` carries a basis without naming `feasible`

- [ ] **Step 1: Write the failing tests** in `crates/lp/tests/lp.rs`

```rust
#[test]
fn e_coli_core_grows_at_the_rate_cobrapy_reports() {
    let m = ecoli();
    let mut lp = Lp::new(&m);
    let o = &m.objectives[m.active_objective];
    lp.set_objective(&o.terms, o.maximize);
    let s = lp.solve(None);
    assert_eq!(s.status, Status::Optimal);
    assert!((s.objective.unwrap() - 0.8739215069684303).abs() < 1e-9);
    assert_eq!(s.fluxes.len(), m.reactions.len());
}

#[test]
fn the_atpm_variant_is_infeasible_with_a_certificate() {
    // R_ATPM lower bound 500, the infeasible fixture of fbc_curation's conftest
    let s = atpm_500().solve(None);
    assert_eq!(s.status, Status::Infeasible);
    assert!(s.objective.is_none());
    let farkas = atpm_500().certify_infeasible().unwrap();
    assert!(farkas.iter().filter(|r| *r != "0").count() > 0);
}

#[test]
fn a_warm_started_solve_gives_the_same_answer_as_a_cold_one() {
    // the basis of the wild type, then one reaction knocked out, both ways
}

#[test]
fn ten_solves_give_bit_identical_fluxes() {
    let mut all = std::collections::BTreeSet::new();
    for _ in 0..10 { all.insert(format!("{:?}", wild_type().solve(None).fluxes)); }
    assert_eq!(all.len(), 1);
}

#[test]
fn a_held_objective_row_is_released_by_relaxing_it() {
    // hold at (z, z), solve, release to (-inf, inf), and the optimum is the wild type again
}

#[test]
fn an_unbounded_problem_reports_unbounded() {
    // a reaction with infinite upper bound in the objective and no row constraining it
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-lp`
Expected: the crate does not build - `Lp` is not defined.

- [ ] **Step 3: Implement `Lp`**

One `feasible::Var` per reaction in index order and one `Constr` per row of the stoichiometry, so a `usize` from `crates/model` indexes the linear program directly. Every solve uses `Options::default().method(Method::Auto).threads(1).concurrent(false)`, plus `.warm_start(basis.clone())` when one is given. Map `Outcome::Optimal` to `Status::Optimal` with the objective, the values and the basis; `Infeasible` and `Unbounded` to their statuses with `objective: None`; `Stopped` to `Status::Other`. `certify_infeasible` calls `solve_exact` with the same options and renders `InfeasibilityCertificate::farkas()` through `BigRational::to_string`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-lp`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(lp): the flux balance linear program over feasible, warm started and certified"
```

---

### Task 5: Flux balance analysis

**Files:**
- Create: `crates/algorithms/Cargo.toml`, `crates/algorithms/src/lib.rs`, `crates/algorithms/src/fba.rs`
- Modify: `Cargo.toml` (add `crates/algorithms`)
- Test: `crates/algorithms/tests/fba.rs`

**Interfaces:**
- Consumes: `FbcModel`, `Lp`, `Solved`, `Status`, `Basis`.
- Produces:
  - `pub struct FbaResult { pub objective_id: String, pub status: Status, pub value: Option<f64>, pub fluxes: Vec<f64> }`
  - `pub fn fba(model: &FbcModel, objective: usize) -> FbaResult`
  - `pub fn fba_all(model: &FbcModel) -> Vec<FbaResult>` - one entry per objective of the model, in document order, because FROG asks for an entry per objective

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn the_wild_type_objective_matches_cobrapy() {
    let m = ecoli();
    let r = fba(&m, m.active_objective);
    assert_eq!(r.objective_id, "obj");
    assert_eq!(r.status, Status::Optimal);
    assert!((r.value.unwrap() - 0.8739215069684303).abs() < 1e-9);
}

#[test]
fn every_objective_of_a_two_objective_model_is_reported() {
    // the multiobjective fixture: `obj` and `obj_acetate`, both optimal, different values
    let rs = fba_all(&two_objective());
    assert_eq!(rs.len(), 2);
    assert_eq!(rs.iter().map(|r| r.objective_id.as_str()).collect::<Vec<_>>(), ["obj", "obj_acetate"]);
}

#[test]
fn an_infeasible_model_reports_infeasible_with_no_value() {
    let r = fba(&atpm_500_model(), 0);
    assert_eq!(r.status, Status::Infeasible);
    assert!(r.value.is_none());
}

#[test]
fn an_objective_with_every_coefficient_zero_is_optimal_at_zero() {
    // no objective to push: the problem is a feasibility question and 0.0 is the answer
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-algorithms --test fba`
Expected: FAIL - `fba` is not defined.

- [ ] **Step 3: Implement `fba` and `fba_all`**

Build one `Lp`, set the objective from `model.objectives[objective]`, solve cold, and carry the status straight through. `fba_all` reuses one `Lp` across objectives, warm starting each from the previous basis.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-algorithms`
Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(algorithms): flux balance analysis per objective"
```

---

### Task 6: Flux variability analysis

**Files:**
- Create: `crates/algorithms/src/fva.rs`
- Test: `crates/algorithms/tests/fva.rs`

**Interfaces:**
- Consumes: Task 5's `FbaResult`, `Lp`, `FbcModel`.
- Produces:
  - `pub struct FvaRow { pub reaction: String, pub flux: Option<f64>, pub status: Status, pub minimum: Option<f64>, pub maximum: Option<f64> }`
  - `pub fn fva(model: &FbcModel, objective: usize, fraction_of_optimum: f64, reactions: &[usize]) -> Vec<FvaRow>`

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn the_reference_flux_is_the_flux_in_the_optimal_solution() {
    // what the specification asks and what cobrapy and cameo both got wrong until #110
    let m = ecoli();
    let rows = fva(&m, m.active_objective, 1.0, &[m.reaction_index("R_PGI").unwrap()]);
    let wild = fba(&m, m.active_objective);
    assert_eq!(rows[0].flux, Some(wild.fluxes[m.reaction_index("R_PGI").unwrap()]));
}

#[test]
fn the_first_ten_reactions_match_cobrapy() {
    // the benchmark subset, against the values in the design's Stage 0 result: within 1e-6
}

#[test]
fn a_minimised_objective_is_held_from_above() {
    // Review Focus 2: for a minimised objective, fraction_of_optimum bounds the objective row
    // ABOVE at fraction * z, not below; a model whose objective is `minimize` gives the same
    // bounds whether it is written as minimize z or maximize -z
    let min_rows = fva(&minimize_model(), 0, 0.9, &[0]);
    let max_rows = fva(&negated_maximize_model(), 0, 0.9, &[0]);
    assert!((min_rows[0].minimum.unwrap() - max_rows[0].minimum.unwrap()).abs() < 1e-9);
}

#[test]
fn a_fraction_below_one_widens_the_interval() {
    // 0.9 gives a minimum no greater and a maximum no smaller than 1.0 does
}

#[test]
fn a_row_is_optimal_when_either_direction_solved() {
    // the compound termination status rule: one failed direction is a missing value for that
    // direction only, and the row's status stays optimal
}

#[test]
fn every_row_is_infeasible_when_the_model_is() {
    let rows = fva(&atpm_500_model(), 0, 1.0, &[0]);
    assert_eq!(rows[0].status, Status::Infeasible);
    assert!(rows[0].minimum.is_none() && rows[0].maximum.is_none() && rows[0].flux.is_none());
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-algorithms --test fva`
Expected: FAIL - `fva` is not defined.

- [ ] **Step 3: Implement `fva`**

Solve the objective first to get `z` and the reference fluxes; if that is not optimal, every row is that status with no values. Then `hold_objective` at `(fraction * z, f64::INFINITY)` for a maximised objective and `(f64::NEG_INFINITY, fraction * z)` for a minimised one. For each reaction minimise and then maximise it, every re-solve warm started from the basis of the previous one, and release the held row at the end. A direction that does not come back optimal is `None` for that direction; the row's status is `Optimal` if either direction solved.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-algorithms`
Expected: 10 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(algorithms): flux variability analysis, warm started, with the reference flux"
```

---

### Task 7: Reaction and gene deletion

**Files:**
- Create: `crates/algorithms/src/deletion.rs`
- Test: `crates/algorithms/tests/deletion.rs`

**Interfaces:**
- Consumes: `Lp`, `FbcModel::knockouts`, Task 5's `fba`.
- Produces:
  - `pub struct DeletionRow { pub id: String, pub status: Status, pub value: Option<f64> }`
  - `pub fn reaction_deletion(model: &FbcModel, objective: usize, reactions: &[usize]) -> Vec<DeletionRow>`
  - `pub fn gene_deletion(model: &FbcModel, objective: usize, genes: &[usize]) -> Vec<DeletionRow>`

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn knocking_out_an_essential_reaction_is_infeasible_or_zero_but_never_the_wild_type() {
    // R_ACONTa of e_coli_core gives 0.0, not 0.8739
    let m = ecoli();
    let rows = reaction_deletion(&m, m.active_objective, &[m.reaction_index("R_ACONTa").unwrap()]);
    assert!(rows[0].value.unwrap().abs() < 1e-9);
}

#[test]
fn the_regression_of_issue_108_cannot_recur() {
    // the test the design names: an `and` subunit must bite, an `or` isozyme must not
    let m = ecoli();
    let wild = fba(&m, m.active_objective).value.unwrap();
    let g = |id: &str| gene_deletion(&m, m.active_objective, &[m.gene_index(id).unwrap()])[0].value.unwrap();
    assert!(g("G_b2276") < 0.5);
    assert!((g("G_b0008") - wild).abs() < 1e-9);
}

#[test]
fn the_nine_benchmark_genes_match_cobrapy() {
    // the first 8 gene products by sorted identifier plus G_b2276 and G_b0008, within 1e-6
    // of the values in the design's Stage 0 result
}

#[test]
fn the_ten_benchmark_reactions_match_cobrapy() { /* within 1e-6 */ }

#[test]
fn a_gene_in_no_association_leaves_the_objective_at_the_wild_type() { }

#[test]
fn a_model_with_no_gene_products_has_an_empty_gene_deletion_table() {
    // e_coli_core_no_genes.xml
    let m = no_genes();
    assert!(m.gene_products.is_empty());
    assert!(gene_deletion(&m, m.active_objective, &[]).is_empty());
}

#[test]
fn a_deletion_which_makes_the_model_infeasible_is_infeasible_not_zero() {
    // the status is Infeasible and the value is None, never Some(0.0)
}

#[test]
fn bounds_are_restored_after_every_deletion() {
    // the wild type solves to the same value before and after a batch of deletions
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-algorithms --test deletion`
Expected: FAIL - `reaction_deletion` is not defined.

- [ ] **Step 3: Implement both**

One `Lp`, solved once for the wild-type basis. Per entry: set the affected bounds to `(0.0, 0.0)`, re-solve warm started, record, restore the saved bounds. `gene_deletion` takes its reaction set from `FbcModel::knockouts`, and a gene that knocks out nothing still gets a row, whose value is the wild type.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-algorithms`
Expected: 18 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(algorithms): single reaction and single gene deletion"
```

---

### Task 8: `crates/frog` and the light benchmark

**Files:**
- Create: `crates/frog/Cargo.toml`, `crates/frog/src/lib.rs`
- Create: `benches/light.rs`, and the `[[bench]]` entry it needs
- Modify: `Cargo.toml` (add `crates/frog`)
- Test: `crates/frog/tests/frog.rs`

**Interfaces:**
- Consumes: every result type of Tasks 5 to 7.
- Produces, with field names and serialised spelling matching `src/fbc_curation/frog.py` of `fbc_curation` exactly, each `#[derive(Serialize)]`:
  - `pub enum StatusCode { Optimal, Infeasible }`, serialised `"optimal"` and `"infeasible"`
  - `pub struct FrogObjective { pub model: String, pub objective: String, pub status: StatusCode, pub value: Option<f64> }`
  - `pub struct FrogFvaSingle { pub model: String, pub objective: String, pub reaction: String, pub flux: Option<f64>, pub status: StatusCode, pub minimum: Option<f64>, pub maximum: Option<f64>, pub fraction_optimum: f64 }`
  - `pub struct FrogReactionDeletion { pub model: String, pub objective: String, pub reaction: String, pub status: StatusCode, pub value: Option<f64> }`
  - `pub struct FrogGeneDeletion { pub model: String, pub objective: String, pub gene: String, pub status: StatusCode, pub value: Option<f64> }`
  - `pub struct FrogTables { pub objective: Vec<FrogObjective>, pub fva: Vec<FrogFvaSingle>, pub reaction_deletion: Vec<FrogReactionDeletion>, pub gene_deletion: Vec<FrogGeneDeletion> }`
  - `pub fn status_code(status: &Status) -> StatusCode` - `Optimal` maps to `Optimal`; `Infeasible`, `Unbounded` and `Other` all map to `Infeasible`, since FROG has no third status

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn every_non_optimal_outcome_becomes_infeasible() {
    for s in [Status::Infeasible, Status::Unbounded, Status::Other("iteration limit".into())] {
        assert_eq!(status_code(&s), StatusCode::Infeasible);
    }
    assert_eq!(status_code(&Status::Optimal), StatusCode::Optimal);
}

#[test]
fn a_row_serialises_to_the_field_names_fbc_curation_reads() {
    let json = serde_json::to_value(&FrogFvaSingle { /* ... */ }).unwrap();
    for key in ["model", "objective", "reaction", "flux", "status", "minimum", "maximum", "fraction_optimum"] {
        assert!(json.get(key).is_some(), "missing {key}");
    }
    assert_eq!(json["status"], "optimal");
}

#[test]
fn a_missing_value_serialises_as_null_not_as_nan() {
    let json = serde_json::to_string(&FrogObjective { value: None, /* ... */ }).unwrap();
    assert!(json.contains("\"value\":null"));
}

#[test]
fn the_tables_of_e_coli_core_have_a_row_per_objective_reaction_and_gene() {
    // 1 objective row, 95 fva rows, 95 reaction deletion rows, 137 gene deletion rows
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-frog`
Expected: the crate does not build.

- [ ] **Step 3: Implement the tables and the status mapping**

Plain structs with `serde` derives and `#[serde(rename_all = "snake_case")]` on `StatusCode`. No file writing and no COMBINE archive: the format stays in Python.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test --all-features`
Expected: 26 passed across the workspace.

- [ ] **Step 5: Write the light benchmark** in `benches/light.rs`

`criterion` with four benchmarks over `tests/data/e_coli_core.xml`: the flux balance analysis over every objective; flux variability over the first 10 reactions by sorted identifier at `fraction_of_optimum = 1.0`; reaction deletion over the same 10; gene deletion over the first 8 gene products by sorted identifier plus `G_b2276` and `G_b0008`. One `light_subset` benchmark runs all four, which is the number the design compares against cobrapy.

- [ ] **Step 6: Run the benchmark and record the number**

Run: `cargo bench --bench light 2>&1 | tail -30`
Expected: `light_subset` reports a time; write it, and the four parts, into `README.md` beside cobrapy's 6.51 ms warm baseline from the design. The Stage 0 spike measured 6.27 ms for this work, so a number far above that is a finding to investigate before the task is complete, not a number to accept.

- [ ] **Step 7: Verify the whole workspace, `wasm32` included**

Run: `cargo fmt --check && cargo clippy --all-targets --all-features -- -D warnings && cargo test --all-features && cargo test --target wasm32-wasip1 && cargo build --target wasm32-unknown-unknown`
Expected: all clean. The `wasm32-wasip1` test run is what shows the engine gives the same answers in wasm, which is the hard requirement this plan must not break.

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat(frog): the four FROG tables as plain data, and the light benchmark"
```

---

## Notes for the executor

- **The repository does not exist yet.** Create it locally and do the work on a branch; creating `matthiaskoenig/fbc-core` on GitHub and pushing needs Matthias's go-ahead, so stop and ask before the first push rather than at the end.
- **Fixtures.** `e_coli_core.xml` and `e_coli_core_no_genes.xml` are copied from `src/fbc_curation/resources/examples/models/` of `fbc_curation`. The infeasible and two-objective variants are built in `tests/conftest.py` there; build them in Rust as small fixture functions that edit the parameter value (`R_ATPM` lower bound to 500.0) or append an objective (`obj_acetate`, maximize, `R_EX_ac_e` coefficient 1.0) rather than committing two more copies of a 2 MB document.
- **The cobrapy numbers** every "matches cobrapy" test asserts against are in the Stage 0 result of the design document: objective 0.8739215069684303, `G_b2276` 0.2117, `G_b0008` the wild type. Regenerate the rest with cobrapy 0.29.1 and GLPK if a test needs a value the design does not list.
- **The inline fixture documents** the tests name - `DOUBLED_REACTANT`, `UNDECLARED_SPECIES`, `GENE_IN_NO_ASSOCIATION`, `QUADRATIC_OBJECTIVE`, `USER_DEFINED_CONSTRAINT`, `FBC_V1` - are minimal `fbc` documents written as `const &str` in the test file that needs them, in the style of `crates/sbml/tests/fbc.rs` of `sbmlsim-core`, which has helpers for exactly this and is worth reading first.
- `crates/model` and `crates/lp` both need `e_coli_core.xml`; keep one copy under `crates/model/tests/data/` and reach it from `crates/lp` by a relative path rather than committing it twice.
