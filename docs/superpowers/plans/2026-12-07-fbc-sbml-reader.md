# SBML-fbc in the sbmlsim reader: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Teach `sbmlsim-sbml` to read the SBML Level 3 `fbc` package into typed data, so that `fbc-core` can build a flux balance problem without its own SBML parser.

**Architecture:** `crates/sbml` of `sbmlsim-core` reads SBML core into plain-data structs and today discards `fbc` entirely: `READ_REQUIRED_PACKAGES` in `crates/sbml/src/model.rs:1126` lists the only package whose elements are read, and everything else is either refused (`required="true"`) or ignored (`required="false"`, which is what `fbc` normally is). This plan adds one entry to that table and one new module, `crates/sbml/src/fbc.rs`, which owns every `fbc` type and its reading. `Model` gains `fbc: Option<Fbc>` and `Reaction` gains three fields. Every change is additive; a consumer which does not read the new fields sees no difference, which is what keeps the ODE path safe.

**Tech Stack:** Rust edition 2024, toolchain 1.100.0, `roxmltree` 0.20, `thiserror` 2. No new dependency.

**Spec:** [`docs/superpowers/specs/2026-12-07-fbc-core-design.md`](../specs/2026-12-07-fbc-core-design.md), section "Stage 1: `fbc` in `sbmlsim-core`".

**Scope:** This plan is Stage 1 of the design only, and it stands on its own: it ships a published `sbmlsim-sbml` which reads `fbc`, useful whether or not `fbc-core` is ever written. Stage 0 (the throwaway `feasible` spike) is not planned, because a spike skips the plan by definition; it runs in parallel and gates Stage 2. Stages 2 (`fbc-core`) and 3 (removing cameo from `fbc_curation`) get their own plans, because Stage 2's `crates/lp` interface depends on what the spike learns about `feasible`, and Stage 3 depends on the published `fbc_core` Python API. Nothing in this plan depends on either.

**Working directory:** `/home/mkoenig/git/sbmlsim-core`, which is 17 commits behind `origin/develop`; pull before starting and work on a branch off `develop`.

## Global Constraints

- Edition 2024, toolchain 1.100.0 as pinned by `rust-toolchain.toml`. No new dependency: `roxmltree` and `thiserror` only.
- Every change to `Model` and `Reaction` is **additive**. No existing field changes name, type or meaning, and no existing behaviour changes except that `fbc` stops being discarded.
- `cargo clippy --all-targets --all-features -- -D warnings` and `cargo fmt --check` pass, as CI runs them.
- The crate must keep building for `wasm32-wasip1` and `wasm32-unknown-unknown`; CI has a per-crate step for this.
- `crates/sbml` is the only published crate of the workspace (`sbmlsim-sbml`, on crates.io at 0.68.0 while the workspace is at 0.70.2). Every public item needs a doc comment, because `missing_docs` style is the crate's convention.
- Nothing is silently dropped. An `fbc` element the reader does not understand is refused, never ignored, following the rule the crate already states for `distrib`: "a model refused is better than a model simulated as if it were not there".
- Doc comments and code comments are prose, in the crate's existing voice: lowercase element names in backticks, the reason before the rule.
- `fbc` namespace URIs: `http://www.sbml.org/sbml/level3/version1/fbc/version1`, `.../version2`, `.../version3`. The table matches with `starts_with`, so the prefix `http://www.sbml.org/sbml/level3/version1/fbc/version` covers all three.

## Review Focus

Input classes the spec implies which no task's own happy path exercises, most likely to bite first. Each has its test in the task that owns the code.

1. **An empty `<fbc:and/>` or `<fbc:or/>`, or a `<fbc:geneProductAssociation/>` with no child.** An empty association is exactly the shape of the bug in `fbc_curation` #108, where an empty GPR evaluated to true and no reaction was ever knocked out. A reasonable person expects a refusal, not a silently true association. Test in Task 5.
2. **`fbc:activeObjective` naming an objective which is not in the list.** A dangling active objective means the model does not say what to optimise. A reasonable person expects a refusal rather than a silent `None`. Test in Task 2.
3. **Two objectives, or two gene products, with the same id.** The flux analysis would report one of them twice under the same key. A reasonable person expects a refusal. Test in Task 2 and Task 3.
4. **`fbc:strict` absent on `<model>`.** It is a required attribute in `fbc` Version 2 and Version 3, and does not exist in Version 1. A reasonable person expects a refusal for V2 and V3, and `false` for V1. Test in Task 1.
5. **`fbc` Version 1 `<fbc:fluxBound>` elements.** Version 1 carried bounds as list elements, not as attributes on the reaction, so reading a V1 model through the Version 2 path would give a model with no bounds at all and a flux analysis of nonsense. A reasonable person expects a refusal naming the element. Test in Task 4.

---

### Task 1: The `fbc` module, the package table, and `Fbc` on `Model`

**Files:**
- Create: `crates/sbml/src/fbc.rs`
- Modify: `crates/sbml/src/lib.rs` (add `mod fbc;`, `pub use fbc::*;`, and the package paragraph of the module docs at lines 35-50)
- Modify: `crates/sbml/src/model.rs` (`READ_REQUIRED_PACKAGES` at 1126, `Model` at 326-366, the `Model` construction at ~1040)
- Test: `crates/sbml/tests/fbc.rs`

**Interfaces:**
- Consumes: the existing private helpers of `model.rs` - `err`, `req`, `opt`, `flag`, `child`, `items`, and the type alias `X` for a `roxmltree` node. `fbc.rs` needs them, so make them `pub(crate)`.
- Produces:
  ```rust
  pub struct Fbc {
      pub strict: bool,
      pub objectives: Vec<Objective>,
      pub active_objective: Option<String>,
      pub gene_products: Vec<GeneProduct>,
      pub has_user_defined_constraints: bool,
  }
  // on Model: pub fbc: Option<Fbc>
  pub(crate) fn read_fbc(model: X, ns: &str) -> Result<Fbc, ReadError>
  pub(crate) fn fbc_namespace(root: X) -> Option<String>
  ```
  `Model::fbc` is `None` when the document declares no `fbc` namespace, so one check tells a consumer whether this is a flux balance model. `Objective` and `GeneProduct` arrive empty in this task and are filled in Tasks 2 and 3.

- [ ] **Step 1: Write the failing tests**

The test file needs four helpers, which every later task reuses. Write them in
this task:

```rust
// crates/sbml/tests/fbc.rs
use sbmlsim_sbml::{Gpr, ObjectiveKind, ReadError, read};

const FBC_V2: &str = "http://www.sbml.org/sbml/level3/version1/fbc/version2";
const STRICT: &str = r#"fbc:strict="true""#;

/// An SBML level 3 version 1 document which declares `fbc` version 2 with
/// `required="false"`, `model_attrs` on `<model>` and `body` inside it.
fn fbc_doc(model_attrs: &str, body: &str) -> String { /* format! around the two */ }

/// The same with `fbc:required="true"`.
fn fbc_doc_required(model_attrs: &str, body: &str) -> String { }

/// The same declaring `fbc` version 3.
fn fbc_v3_doc(body: &str) -> String { }

/// The text of `tests/data/{name}`, as `tests/read.rs:4` reads a fixture.
fn data(name: &str) -> String { }
```

```rust
#[test]
fn a_required_fbc_document_is_read() {
    // fbc:required="true" was refused with ReadError::Package before
    let model = read(&fbc_doc_required(STRICT, "")).unwrap().model;
    assert!(model.fbc.is_some());
}

#[test]
fn a_document_without_fbc_has_no_fbc() {
    let model = read(CORE_ONLY).unwrap().model;
    assert!(model.fbc.is_none());
}

#[test]
fn strict_is_read() {
    assert!(read(&fbc_doc(STRICT, "")).unwrap().model.fbc.unwrap().strict);
    assert!(!read(&fbc_doc(r#"fbc:strict="false""#, "")).unwrap().model.fbc.unwrap().strict);
}

#[test]
fn strict_is_required_in_version_2() {
    // Review Focus 4
    assert!(matches!(read(&fbc_doc("", "")), Err(ReadError::Xml(m)) if m.contains("strict")));
}

#[test]
fn an_unknown_fbc_element_is_refused() {
    assert!(read(&fbc_doc(STRICT, "<fbc:listOfSomethingNew/>")).is_err());
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: FAIL, the test file does not compile because `Model` has no field `fbc`.

- [ ] **Step 3: Add the `fbc` types and `read_fbc` in `crates/sbml/src/fbc.rs`**

Declare `Fbc` as in the Interfaces block, with `Objective`, `FluxObjective`, `ObjectiveKind`, `GeneProduct` and `Gpr` as empty-for-now types with their final shapes (Tasks 2, 3 and 5 fill the reading):

```rust
pub enum ObjectiveKind { Maximize, Minimize }
pub struct FluxObjective { pub id: Option<String>, pub reaction: String, pub coefficient: f64 }
pub struct Objective { pub id: String, pub kind: ObjectiveKind, pub flux_objectives: Vec<FluxObjective> }
pub struct GeneProduct { pub id: String, pub label: String, pub name: Option<String> }
pub enum Gpr { And(Vec<Gpr>), Or(Vec<Gpr>), Ref(String) }
```

All derive `Debug, Clone, PartialEq`, as the rest of `model.rs` does. `read_fbc` reads `strict` only in this task: required for `fbc` Version 2 and 3, `false` for Version 1, which the namespace URI distinguishes. `fbc_namespace(root)` finds the declared `fbc` namespace among the root's namespace declarations.

- [ ] **Step 4: Register `fbc` in `READ_REQUIRED_PACKAGES` of `crates/sbml/src/model.rs`**

Add the entry with prefix `"http://www.sbml.org/sbml/level3/version1/fbc/version"` and the element names the reader understands:

```rust
&[
    "listOfObjectives", "objective", "listOfFluxObjectives", "fluxObjective",
    "listOfGeneProducts", "geneProduct",
    "geneProductAssociation", "and", "or", "geneProductRef",
    "listOfUserDefinedConstraints", "userDefinedConstraint",
    "listOfUserDefinedConstraintComponents", "userDefinedConstraintComponent",
    "listOfKeyValuePairs", "keyValuePair",
]
```

`fluxBound` and `listOfFluxBounds` are deliberately absent, so a Version 1 model which carries bounds that way is refused rather than read without bounds (Task 4). Extend the doc comment above the table: it currently says a read package "annotates and computes nothing", which is true of `distrib` and not of `fbc`; say instead that `fbc` is read as data for a consumer of the model and changes nothing the compiler computes.

- [ ] **Step 5: Add `fbc: Option<Fbc>` to `Model` and fill it**

Add the field to `Model` in `crates/sbml/src/model.rs` with a doc comment, and in the `Model` construction set it from `fbc_namespace(root).map(|ns| read_fbc(m, &ns)).transpose()?`. `read_model` needs the root node for the namespace lookup, or the namespace passed in; pick whichever keeps the existing signature tidiest and say which in the commit.

- [ ] **Step 6: Wire the module in `crates/sbml/src/lib.rs`**

`mod fbc;` beside `mod model;`, `pub use fbc::*;` beside `pub use model::*;`, and rewrite the packages paragraph of the module docs (lines 35-50) so it names `fbc` as read into `Model::fbc` rather than listed among the ignored packages.

- [ ] **Step 7: Run the tests to verify they pass**

Run: `cargo test -p sbmlsim-sbml --test fbc && cargo test -p sbmlsim-sbml`
Expected: PASS, and every existing test of the crate still passes.

- [ ] **Step 8: Commit**

```bash
git add crates/sbml/src/fbc.rs crates/sbml/src/lib.rs crates/sbml/src/model.rs crates/sbml/tests/fbc.rs
git commit -m "feat(sbml): read the fbc package into Model::fbc"
```

---

### Task 2: Objectives and flux objectives

**Files:**
- Modify: `crates/sbml/src/fbc.rs`
- Test: `crates/sbml/tests/fbc.rs`

**Interfaces:**
- Consumes: `Fbc`, `Objective`, `FluxObjective`, `ObjectiveKind` of Task 1.
- Produces: `Fbc::objectives` and `Fbc::active_objective` filled. `Objective::kind` is `ObjectiveKind::Maximize` for `fbc:type="maximize"` and `Minimize` for `"minimize"`; any other value is refused.

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn objectives_are_read_in_order() {
    // two objectives, the second minimising, with one flux objective each
    let fbc = read(&fbc_doc(STRICT, TWO_OBJECTIVES)).unwrap().model.fbc.unwrap();
    assert_eq!(fbc.objectives.len(), 2);
    assert_eq!(fbc.objectives[0].id, "obj");
    assert_eq!(fbc.objectives[0].kind, ObjectiveKind::Maximize);
    assert_eq!(fbc.objectives[1].kind, ObjectiveKind::Minimize);
    assert_eq!(fbc.active_objective.as_deref(), Some("obj"));
}

#[test]
fn flux_objectives_keep_reaction_and_coefficient() {
    let o = &read(&fbc_doc(STRICT, TWO_OBJECTIVES)).unwrap().model.fbc.unwrap().objectives[0];
    assert_eq!(o.flux_objectives.len(), 1);
    assert_eq!(o.flux_objectives[0].reaction, "R_BIOMASS");
    assert_eq!(o.flux_objectives[0].coefficient, 1.0);
}

#[test]
fn an_unknown_objective_type_is_refused() { /* fbc:type="sideways" */ }

#[test]
fn a_dangling_active_objective_is_refused() {
    // Review Focus 2: fbc:activeObjective="missing"
    assert!(matches!(read(&xml), Err(ReadError::Xml(m)) if m.contains("activeObjective")));
}

#[test]
fn two_objectives_with_one_id_are_refused() {
    // Review Focus 3
}

#[test]
fn an_objective_without_flux_objectives_is_read_as_empty() {
    // an empty objective is legal; what it means is the consumer's decision
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: FAIL, `objectives` is empty.

- [ ] **Step 3: Read the objectives in `read_fbc`**

`<fbc:listOfObjectives>` holds `<fbc:objective>` elements, each with `fbc:id`, `fbc:type` and a `<fbc:listOfFluxObjectives>` of `<fbc:fluxObjective>` with `fbc:reaction` and `fbc:coefficient`. `fbc:activeObjective` is on `listOfObjectives`. The existing `items` and `child` helpers match core elements by name; `fbc` elements are namespaced, so add a namespaced counterpart in `fbc.rs` rather than changing the core helpers. A coefficient keeps the double of its text, as every other number in this crate does.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add crates/sbml/src/fbc.rs crates/sbml/tests/fbc.rs
git commit -m "feat(sbml): read the objectives of the fbc package"
```

---

### Task 3: Gene products

**Files:**
- Modify: `crates/sbml/src/fbc.rs`
- Test: `crates/sbml/tests/fbc.rs`

**Interfaces:**
- Consumes: `Fbc`, `GeneProduct` of Task 1.
- Produces: `Fbc::gene_products` filled. `label` is required by the `fbc` specification, `name` is optional.

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn gene_products_keep_id_label_and_name() {
    let g = &read(&fbc_doc(STRICT, GENE_PRODUCTS)).unwrap().model.fbc.unwrap().gene_products[0];
    assert_eq!((g.id.as_str(), g.label.as_str()), ("G_b0008", "b0008"));
    assert_eq!(g.name.as_deref(), Some("talB"));
}

#[test]
fn a_gene_product_without_a_label_is_refused() { }

#[test]
fn two_gene_products_with_one_id_are_refused() {
    // Review Focus 3
}

#[test]
fn a_model_without_gene_products_has_an_empty_list() {
    // e_coli_core_no_genes is this case, and the FROG gene deletion table of it is empty
    assert!(read(&fbc_doc(STRICT, "")).unwrap().model.fbc.unwrap().gene_products.is_empty());
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: FAIL, `gene_products` is empty.

- [ ] **Step 3: Read `<fbc:listOfGeneProducts>` in `read_fbc`**

Each `<fbc:geneProduct>` carries `fbc:id`, `fbc:label` and an optional `fbc:name`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add crates/sbml/src/fbc.rs crates/sbml/tests/fbc.rs
git commit -m "feat(sbml): read the gene products of the fbc package"
```

---

### Task 4: Flux bounds on the reaction, and the refusal of Version 1 bounds

**Files:**
- Modify: `crates/sbml/src/fbc.rs`, `crates/sbml/src/model.rs` (`Reaction` at 260-277, the reaction construction at ~696)
- Test: `crates/sbml/tests/fbc.rs`

**Interfaces:**
- Produces: on `Reaction`, `pub lower_flux_bound: Option<String>` and `pub upper_flux_bound: Option<String>`, the **identifiers of the parameters** which carry the values, not the values. Resolving them against `Model::parameters` is `fbc-core`'s job, because only it knows what a bound must be.

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn flux_bounds_are_the_parameter_ids() {
    let r = &read(&fbc_doc(STRICT, REACTION_WITH_BOUNDS)).unwrap().model.reactions[0];
    assert_eq!(r.lower_flux_bound.as_deref(), Some("cobra_0_bound"));
    assert_eq!(r.upper_flux_bound.as_deref(), Some("cobra_default_ub"));
}

#[test]
fn a_reaction_without_flux_bounds_has_none() {
    // the reader does not invent a default; a missing bound under strict is fbc-core's error
}

#[test]
fn a_version_1_flux_bound_element_is_refused() {
    // Review Focus 5: <fbc:listOfFluxBounds> of fbc Version 1 would otherwise give a model
    // with no bounds at all
    assert!(matches!(read(&V1_WITH_FLUX_BOUNDS), Err(ReadError::Xml(m)) if m.contains("fluxBound")));
}

#[test]
fn a_core_reaction_is_unchanged() {
    // a document without fbc reads a reaction with both bounds None
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: FAIL, `Reaction` has no field `lower_flux_bound`.

- [ ] **Step 3: Add the two fields to `Reaction` and read them**

`fbc:lowerFluxBound` and `fbc:upperFluxBound` are namespaced attributes on `<reaction>`. The reaction is read in `model.rs`, which does not know the `fbc` namespace, so pass it in or read the attributes by namespace URI directly; keep the choice consistent with how Task 1 passed the namespace to `read_fbc`. The refusal of `fluxBound` needs no code: `check_read_package_elements` already refuses any `fbc` element absent from the table of Task 1, so the test confirms the table rather than new logic.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cargo test -p sbmlsim-sbml --test fbc && cargo test -p sbmlsim-sbml`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add crates/sbml/src/fbc.rs crates/sbml/src/model.rs crates/sbml/tests/fbc.rs
git commit -m "feat(sbml): read the flux bounds of a reaction"
```

---

### Task 5: Gene product associations

**Files:**
- Modify: `crates/sbml/src/fbc.rs`, `crates/sbml/src/model.rs` (`Reaction`, the reaction construction)
- Test: `crates/sbml/tests/fbc.rs`

**Interfaces:**
- Produces: on `Reaction`, `pub gene_product_association: Option<Gpr>`, with `Gpr` the tree of Task 1.

This is the task the whole project exists to get right. `fbc_curation` #108 was an empty association which evaluated to true, so no reaction was ever knocked out and every gene deletion returned the wild type value, for years, unnoticed.

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn a_single_gene_product_ref_is_a_leaf() {
    assert_eq!(gpr_of(r#"<fbc:geneProductRef fbc:geneProduct="G_b0001"/>"#),
               Gpr::Ref("G_b0001".into()));
}

#[test]
fn an_or_of_two_refs_is_read() {
    // the shape of R_TALA in e_coli_core: talB or talA
    assert_eq!(gpr_of(r#"<fbc:or><fbc:geneProductRef fbc:geneProduct="G_b3916"/>
                         <fbc:geneProductRef fbc:geneProduct="G_b1723"/></fbc:or>"#),
               Gpr::Or(vec![Gpr::Ref("G_b3916".into()), Gpr::Ref("G_b1723".into())]));
}

#[test]
fn an_and_nested_in_an_or_is_read() {
    // the order of the children is the order of the document
}

#[test]
fn a_reaction_without_an_association_has_none() { }

#[test]
fn an_empty_association_is_refused() {
    // Review Focus 1, and the exact shape of fbc_curation #108
    assert!(read(&with_gpr("")).is_err());
}

#[test]
fn an_empty_and_or_or_is_refused() {
    // Review Focus 1: an empty `and` would be vacuously true and an empty `or` vacuously
    // false, and either silently makes a gene non-essential
    assert!(read(&with_gpr("<fbc:and/>")).is_err());
    assert!(read(&with_gpr("<fbc:or/>")).is_err());
}

#[test]
fn an_association_with_two_children_is_refused() {
    // <fbc:geneProductAssociation> holds exactly one of and, or, geneProductRef
}

#[test]
fn a_gene_product_ref_without_a_gene_product_is_refused() { }
```

Add the helper `fn gpr_of(body: &str) -> Gpr`, which wraps `body` in a `<fbc:geneProductAssociation>` on a reaction of an `fbc` document and returns the association, and `fn with_gpr(body: &str) -> String`, which gives the document text.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: FAIL, `Reaction` has no field `gene_product_association`.

- [ ] **Step 3: Read the association into `Gpr` in `crates/sbml/src/fbc.rs`**

Signature:

```rust
pub(crate) fn read_gpr(association: X, ns: &str) -> Result<Gpr, ReadError>
```

The element has exactly one child, one of `and`, `or` or `geneProductRef`; anything else is an error naming the element. `and` and `or` recurse over their children and are refused when they have none. Depth is not limited: an association nests as deeply as the document does. Add the field to `Reaction` and read it in the reaction construction of `model.rs`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add crates/sbml/src/fbc.rs crates/sbml/src/model.rs crates/sbml/tests/fbc.rs
git commit -m "feat(sbml): read the gene product association of a reaction"
```

---

### Task 6: Version 3 user-defined constraints are declared, not dropped

**Files:**
- Modify: `crates/sbml/src/fbc.rs`
- Test: `crates/sbml/tests/fbc.rs`

**Interfaces:**
- Produces: `Fbc::has_user_defined_constraints: bool`.

Task 1 put `userDefinedConstraint` and `keyValuePair` in the table of read elements, so a Version 3 document is not refused. They are not typed, which would silently drop a constraint that changes the answer. The flag is the smallest honest alternative: the reader says they are there and `fbc-core` refuses the flux analysis.

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn user_defined_constraints_are_declared() {
    let fbc = read(&fbc_v3_doc(WITH_USER_CONSTRAINT)).unwrap().model.fbc.unwrap();
    assert!(fbc.has_user_defined_constraints);
}

#[test]
fn a_model_without_user_defined_constraints_declares_none() {
    assert!(!read(&fbc_doc(STRICT, "")).unwrap().model.fbc.unwrap().has_user_defined_constraints);
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: FAIL, the flag is always `false`.

- [ ] **Step 3: Set the flag in `read_fbc`**

`true` when a non-empty `<fbc:listOfUserDefinedConstraints>` is present. Document on the field that the constraints themselves are not read and that a consumer which solves the model must refuse it.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cargo test -p sbmlsim-sbml --test fbc`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add crates/sbml/src/fbc.rs crates/sbml/tests/fbc.rs
git commit -m "feat(sbml): declare the user defined constraints of fbc version 3"
```

---

### Task 7: A real model, the module documentation, and the release

**Files:**
- Create: `crates/sbml/tests/data/e_coli_core_fbc.xml` - `e_coli_core` reduced to about ten reactions, keeping both gene association shapes, both bound parameters and one objective
- Modify: `crates/sbml/tests/fbc.rs`, `crates/sbml/src/lib.rs` (the doc example), `release-notes/<version>.md`
- Test: `crates/sbml/tests/fbc.rs`

**Interfaces:**
- Consumes: everything Tasks 1-6 produce.

- [ ] **Step 1: Write the failing test**

```rust
#[test]
fn the_e_coli_core_fixture_reads_completely() {
    let model = read(&data("e_coli_core_fbc.xml")).unwrap().model;
    let fbc = model.fbc.expect("the fixture declares fbc");
    assert!(fbc.strict);
    assert_eq!(fbc.active_objective.as_deref(), Some("obj"));
    assert_eq!(fbc.objectives[0].flux_objectives[0].reaction, "R_BIOMASS_Ecoli_core_w_GAM");
    // every reaction of a strict model carries both bounds
    assert!(model.reactions.iter().all(|r| r.lower_flux_bound.is_some() && r.upper_flux_bound.is_some()));
    // R_NADH16 is an `and` of subunits, R_TALA an `or` of isozymes
    assert!(matches!(gpr(&model, "R_NADH16"), Gpr::And(_)));
    assert!(matches!(gpr(&model, "R_TALA"), Gpr::Or(_)));
    // every gene named by an association is declared
    let declared: HashSet<&str> = fbc.gene_products.iter().map(|g| g.id.as_str()).collect();
    assert!(refs_of(&model).iter().all(|r| declared.contains(r)));
}
```

Two more helpers for this test: `fn gpr<'a>(model: &'a Model, reaction: &str) -> &'a Gpr`,
the association of the named reaction, and `fn refs_of(model: &Model) -> Vec<&str>`,
every `Gpr::Ref` identifier of every association, flattened.

Build the fixture by trimming `src/fbc_curation/resources/examples/models/e_coli_core.xml` of the `fbc_curation` repository: keep `R_NADH16`, `R_TALA`, `R_BIOMASS_Ecoli_core_w_GAM`, the species and parameters they need, and the gene products their associations name.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cargo test -p sbmlsim-sbml --test fbc::the_e_coli_core_fixture_reads_completely`
Expected: FAIL, the fixture does not exist.

- [ ] **Step 3: Add the fixture and the documentation**

Add the trimmed model, and extend the crate-level doc example in `lib.rs` with a short `fbc` document, so that the published documentation shows how to reach an objective and an association. The doc test runs in CI.

- [ ] **Step 4: Run the whole suite, the lints and the wasm builds**

Run:
```bash
cargo test -p sbmlsim-sbml
cargo clippy --all-targets --all-features -- -D warnings
cargo fmt --check
cargo build -p sbmlsim-sbml --target wasm32-wasip1
cargo build -p sbmlsim-sbml --target wasm32-unknown-unknown
```
Expected: all PASS. The SBML Test Suite jobs of CI are the guard that the ODE path is unchanged; run them if the harness allows it locally.

- [ ] **Step 5: Commit**

```bash
git add crates/sbml/tests/data/e_coli_core_fbc.xml crates/sbml/tests/fbc.rs crates/sbml/src/lib.rs
git commit -m "test(sbml): read the fbc constructs of a real model"
```

- [ ] **Step 6: Release and publish**

Follow `docs/development.md`: a `release/x.y.z` branch off `develop`, a `release-notes/x.y.z.md` entry saying that `sbmlsim-sbml` now reads the `fbc` package, the version bump in the places that document lists, the tag, and `cargo publish -p sbmlsim-sbml`. The published crate is what Stage 2 depends on, so this step is the end of Stage 1, not an afterthought.

---

## Self-review notes

- **Spec coverage.** Every construct the spec's Stage 1 section names has a task: objectives and flux objectives (2), gene products (3), `strict` (1), flux bounds as parameter references (4), the `Gpr` tree of `And`/`Or`/`Ref` (5), Version 3 constructs (6), the additive-change and publish requirements (1 and 7). Two spec statements are refined by this plan and the refinement is deliberate: Version 1 `fluxBound` elements are **refused** rather than read, because reading a Version 1 model through the Version 2 path yields a model with no bounds at all; and Version 3 user constraints are **declared through a flag** rather than ignored, because ignoring them drops something that changes the answer. Both follow the rule the crate already states for `distrib`.
- **Not in this plan, by design.** `Model::fbc` carries no stoichiometric matrix and resolves no bound: both belong to `fbc-core`, as the spec says.
