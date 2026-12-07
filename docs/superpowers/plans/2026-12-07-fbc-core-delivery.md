# fbc-core Stage 2b: delivery

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the engine of stage 2a usable from the command line, from Python and from a browser page, and prove the browser claim by running the light benchmark in a real page with no network call after load.

**Architecture:** One JSON contract, three callers. `crates/abi` owns the request and response shapes and their version, so the command line, the Python extension and the wasm module cannot disagree about what an answer looks like. `crates/cli` is a thin binary over it; `crates/python` is pyo3 with abi3, built by maturin; `crates/wasm` passes JSON through module memory behind `extern "C"`, with a `js/*.mjs` wrapper over that. Nothing in `crates/model`, `crates/lp`, `crates/algorithms` or `crates/frog` changes shape to suit a caller.

**Tech Stack:** Rust edition 2024, toolchain 1.100.0; `serde`/`serde_json`; `clap` for the command line; `pyo3` with `abi3-py314` and maturin; `wasm32-unknown-unknown` with no bindgen; Node for the wrapper tests; Playwright with headless chromium for the page test.

**Spec:** `docs/superpowers/specs/2026-12-07-fbc-core-design.md` (this repository). Read Stage 2, "Release and delivery", "What success looks like" and "What is left to the builder", and the Stage 0 result.

**Repository:** `matthiaskoenig/fbc-core`, which exists; `develop` is the base and carries stage 2a.

**Scope:** This is plan 2b of two. Stage 2a built the engine: `fbc-core-model`, `fbc-core-lp`, `fbc-core-algorithms`, `fbc-core-frog`, 67 tests green natively and in `wasm32-wasip1`. This plan adds the callers and the publishing machinery. Stage 3 - removing cameo from `fbc_curation` - needs `fbc_core` on PyPI, which Task 7 produces but does not itself publish.

## Global Constraints

- MIT license; no GPL dependency; no C or C++ dependency anywhere in the path.
- **The browser is a hard requirement, not a preference.** Everything in the core path builds for `wasm32-unknown-unknown`. The page test is the proof, and a failing page test is a failing plan, not a known limitation.
- Edition 2024, toolchain 1.100.0, shared workspace version, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo fmt --check`, the `wasm32-wasip1` clippy and test steps, and the `wasm32-unknown-unknown` build, all green on every commit.
- Determinism: `Method::Auto`, `threads(1)`, `concurrent(false)`, identical on `wasm32`. No caller may offer a flag that changes them.
- The FROG `StatusCode` has exactly two values; the field names and spelling of `crates/frog` match `src/fbc_curation/frog.py` and do not change here.
- `Cargo.lock` is committed. `feasible` stays pinned at the version the lock names.
- `fbc_core` is the Python distribution name, built by maturin as an abi3 wheel for manylinux x86_64 and aarch64, macOS arm64 and x86_64, and Windows x86_64.
- Never add agent attribution to a commit message, a pull request description, a comment or a document.

## Review Focus

Five conditions the spec implies that no happy path here exercises, most likely to bite first:

1. **A panic crossing a foreign boundary.** Stage 2a's ledger defers this deliberately: `fba(&m, 99)` and an out-of-range reaction index panic, which is idiomatic in Rust and an abort in pyo3 and a trap in wasm, killing the interpreter or the module rather than returning an error. Every entry point must turn a bad index into a reported error. Pinned in Tasks 1 and 3.
2. **A non-finite number in JSON.** `serde_json` cannot represent `NaN` or infinity: a flux or a bound that is infinite - which an unbounded direction or a non-strict model produces legitimately - either serialises as `null` and is read as a missing value, or fails the whole response. The contract must say which, and say it once. Pinned in Task 1.
3. **A zero-length or oversized response through module memory.** `allocate(0)` gives the null pointer, and a response the module cannot allocate gives one too; a wrapper that does not check reads from address zero. Pinned in Task 4.
4. **A model the reader refuses, reaching a caller.** An `fbc` V1 document, a quadratic objective, a bound naming no parameter: each is an error from stage 2a, and each caller must report it with the message rather than emit empty tables or exit zero. Pinned in Tasks 2, 3 and 5.
5. **The page needing a network call after load.** The spec's requirement is client-side with no backend, so the test must assert the absence of requests, not merely that the numbers appear. A page that silently fetches the model, a polyfill or a CDN module passes a naive test and fails the requirement. Pinned in Task 6.

---

## File Structure

| File | Responsibility |
|---|---|
| `crates/abi/src/lib.rs` | the request and response shapes, their version, and the error shape |
| `crates/cli/src/main.rs` | `fbc-core` on the command line |
| `crates/python/src/lib.rs` | pyo3 module `fbc_core._core` |
| `python/fbc_core/__init__.py` | the Python surface over `_core` |
| `pyproject.toml` | maturin, abi3, the distribution metadata |
| `crates/wasm/src/lib.rs` | `extern "C"`: `allocate`, `deallocate`, one entry per algorithm |
| `js/fbc-core.mjs` | the wrapper: instantiate, call, decode |
| `js/test/*.test.mjs` | the wrapper under Node |
| `docs/demo/index.html` | the page that runs the light benchmark |
| `js/test/page.test.mjs` | the page under headless chromium |
| `.github/workflows/publish.yml` | the wheels and the npm package |

---

### Task 1: `crates/abi`, the one contract

**Files:**
- Create: `crates/abi/Cargo.toml`, `crates/abi/src/lib.rs`
- Modify: `Cargo.toml` (members, and `serde`/`serde_json` already present)
- Test: `crates/abi/tests/abi.rs`

**Interfaces:**
- Consumes: `fbc-core-frog`'s `FrogTables`, `fbc-core-algorithms`' result types, `fbc-core-model`'s `ModelError`.
- Produces:
  - `pub const ABI_VERSION: u32 = 1;`
  - `pub enum Request { Fba { objective: Option<String> }, Fva { objective: Option<String>, fraction_of_optimum: f64, reactions: Option<Vec<String>> }, ReactionDeletion { objective: Option<String>, reactions: Option<Vec<String>> }, GeneDeletion { objective: Option<String>, genes: Option<Vec<String>> }, Frog { fraction_of_optimum: f64 } }`, `#[derive(Deserialize)]`, `#[serde(tag = "algorithm", rename_all = "snake_case")]`. Every selector is by **identifier, not index**, which is what keeps Review Focus 1 out of reach of a caller; `None` means the whole model.
  - `pub struct Response { pub abi_version: u32, pub result: Outcome }`, `#[derive(Serialize)]`
  - `pub enum Outcome { Ok(Value), Error { message: String } }` with `#[serde(rename_all = "snake_case")]`, `Value` being the algorithm's own serialised result
  - `pub fn run(model_text: &str, request: &Request) -> Response` - reads the document, builds the model, resolves every identifier to an index, runs the algorithm, and turns **every** failure into `Outcome::Error` with the message. It does not panic and it does not return `Result`.
  - `pub fn run_json(model_text: &str, request_json: &str) -> String` - the whole contract as one call, which is what all three callers use

- [ ] **Step 1: Write the failing tests** in `crates/abi/tests/abi.rs`

```rust
#[test]
fn a_flux_balance_request_answers_with_the_growth_rate() {
    let out = run_json(&ecoli_text(), r#"{"algorithm":"fba"}"#);
    let v: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(v["abi_version"], 1);
    assert!((v["result"]["ok"][0]["value"].as_f64().unwrap() - 0.8739215069684303).abs() < 1e-9);
}

#[test]
fn an_unknown_reaction_is_an_error_and_not_a_panic() {
    // Review Focus 1: a caller names reactions, never indices, so a bad name is a message
    let out = run_json(&ecoli_text(), r#"{"algorithm":"fva","fraction_of_optimum":1.0,"reactions":["R_nope"]}"#);
    let v: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert!(v["result"]["error"]["message"].as_str().unwrap().contains("R_nope"));
}

#[test]
fn an_unknown_objective_is_an_error() { /* message names the objective */ }

#[test]
fn a_document_the_reader_refuses_is_an_error_with_its_message() {
    // an fbc V1 document; the message mentions fbc rather than being empty
}

#[test]
fn a_request_that_is_not_json_is_an_error_and_not_a_panic() {
    let v: serde_json::Value = serde_json::from_str(&run_json("", "not json")).unwrap();
    assert!(v["result"]["error"]["message"].as_str().is_some());
}

#[test]
fn an_infinite_bound_serialises_as_null_and_round_trips_as_a_missing_value() {
    // Review Focus 2: serde_json cannot write NaN or infinity. A non-strict model's unbounded
    // reaction must come back as null rather than failing the whole response
    let out = run_json(&non_strict_text(), r#"{"algorithm":"fba"}"#);
    let v: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(v["abi_version"], 1);
    assert!(v["result"].get("error").is_none(), "{out}");
}

#[test]
fn every_algorithm_of_the_contract_answers() {
    for request in [
        r#"{"algorithm":"fba"}"#,
        r#"{"algorithm":"fva","fraction_of_optimum":1.0,"reactions":["R_PGI"]}"#,
        r#"{"algorithm":"reaction_deletion","reactions":["R_PGI"]}"#,
        r#"{"algorithm":"gene_deletion","genes":["G_b2276"]}"#,
        r#"{"algorithm":"frog","fraction_of_optimum":1.0}"#,
    ] {
        let v: serde_json::Value = serde_json::from_str(&run_json(&ecoli_text(), request)).unwrap();
        assert!(v["result"].get("ok").is_some(), "{request}: {v}");
    }
}

#[test]
fn a_gene_is_named_by_its_id_or_its_label() {
    // `G_b0008` and `b0008` must both resolve, as they do in the engine
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-abi`
Expected: the crate does not build - `run_json` is not defined.

- [ ] **Step 3: Implement the contract**

Resolve identifiers with `FbcModel::reaction_index` and `FbcModel::gene_index`, and report an unknown one as `Outcome::Error` naming it. Serialise `f64` through a helper that maps a non-finite value to `null`, applied to every optional number of the response, which is the single place Review Focus 2 is decided. `run` catches nothing: it is written so that no path panics, and the tests are what hold that.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-abi`
Expected: 8 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(abi): the one JSON contract of the callers"
```

---

### Task 2: `crates/cli`

**Files:**
- Create: `crates/cli/Cargo.toml`, `crates/cli/src/main.rs`
- Test: `crates/cli/tests/cli.rs`

**Interfaces:**
- Consumes: `fbc-core-abi`'s `run_json`.
- Produces: the binary `fbc-core`, with `fbc-core frog <model> [--fraction <f>]`, `fbc-core fba <model> [--objective <id>]`, `fbc-core fva <model> [--fraction <f>] [--reaction <id>]...`, `fbc-core reaction-deletion <model> [--reaction <id>]...`, `fbc-core gene-deletion <model> [--gene <id>]...`. Each writes the `Response` as JSON to standard output. **Exit status is 0 for `Outcome::Ok` and 1 for `Outcome::Error`**, and the message goes to standard error as well as into the JSON.

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn frog_writes_the_four_tables_and_exits_zero() {
    let out = run(&["frog", MODEL]);
    assert_eq!(out.status.code(), Some(0));
    let v: serde_json::Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(v["result"]["ok"]["objective"].as_array().unwrap().len(), 1);
    assert_eq!(v["result"]["ok"]["gene_deletion"].as_array().unwrap().len(), 137);
}

#[test]
fn a_model_the_reader_refuses_exits_one_and_says_why() {
    // Review Focus 4
    let out = run(&["fba", "tests/data/fbc_v1.xml"]);
    assert_eq!(out.status.code(), Some(1));
    assert!(String::from_utf8_lossy(&out.stderr).contains("fbc"));
}

#[test]
fn a_missing_file_exits_one_and_names_the_path() { }

#[test]
fn an_unknown_reaction_exits_one_and_names_it() { }

#[test]
fn fva_takes_a_fraction_and_a_subset() { /* two --reaction flags give two rows */ }

#[test]
fn the_output_is_byte_identical_across_two_runs() {
    assert_eq!(run(&["frog", MODEL]).stdout, run(&["frog", MODEL]).stdout);
}
```

Write the helper `run(args) -> std::process::Output` with `env!("CARGO_BIN_EXE_fbc-core")`.

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-cli`
Expected: FAIL - the binary does not exist.

- [ ] **Step 3: Implement the binary with `clap`'s derive**

One subcommand per algorithm, each building the `Request` and handing it to `run_json`. Pretty-print the JSON, since a person reads this.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `cargo test -p fbc-core-cli`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(cli): fbc-core on the command line"
```

---

### Task 3: `crates/python`

**Files:**
- Create: `crates/python/Cargo.toml`, `crates/python/src/lib.rs`
- Create: `pyproject.toml`, `python/fbc_core/__init__.py`, `python/fbc_core/py.typed`
- Test: `python/tests/test_fbc_core.py`

**Interfaces:**
- Consumes: `fbc-core-abi`'s `run_json`.
- Produces: the module `fbc_core._core` with `run_json(model_text: str, request_json: str) -> str`, and over it in `python/fbc_core/__init__.py`: `fba(model_text, objective=None) -> dict`, `fva(model_text, fraction_of_optimum=1.0, reactions=None, objective=None) -> dict`, `reaction_deletion(...)`, `gene_deletion(...)`, `frog(model_text, fraction_of_optimum=1.0) -> dict`, and `class FbcCoreError(Exception)`. Each raises `FbcCoreError` with the message on `Outcome::Error` rather than returning it, because that is what a Python caller expects.

- [ ] **Step 1: Write the failing tests** in `python/tests/test_fbc_core.py`

```python
def test_the_growth_rate_matches_cobrapy(model_text):
    assert abs(fbc_core.fba(model_text)[0]["value"] - 0.8739215069684303) < 1e-9

def test_the_frog_tables_have_a_row_per_objective_reaction_and_gene(model_text):
    t = fbc_core.frog(model_text)
    assert len(t["objective"]) == 1 and len(t["fva"]) == 95
    assert len(t["reaction_deletion"]) == 95 and len(t["gene_deletion"]) == 137

def test_the_regression_of_issue_108_cannot_recur(model_text):
    wild = fbc_core.fba(model_text)[0]["value"]
    g = {r["id"]: r["value"] for r in fbc_core.gene_deletion(model_text, genes=["G_b2276", "G_b0008"])}
    assert g["G_b2276"] < 0.5
    assert abs(g["G_b0008"] - wild) < 1e-9

def test_an_unknown_reaction_raises_rather_than_aborting(model_text):
    # Review Focus 1: a panic here would abort the interpreter
    with pytest.raises(fbc_core.FbcCoreError, match="R_nope"):
        fbc_core.fva(model_text, reactions=["R_nope"])

def test_a_model_the_reader_refuses_raises_with_its_message(fbc_v1_text):
    with pytest.raises(fbc_core.FbcCoreError, match="fbc"):
        fbc_core.fba(fbc_v1_text)

def test_the_wheel_is_abi3():
    # the extension carries no CPython version tag, so one wheel serves every supported version
    assert "abi3" in pathlib.Path(fbc_core._core.__file__).name or sys.platform == "win32"
```

- [ ] **Step 2: Run them and watch them fail**

Run: `uv run --with maturin maturin develop && uv run pytest python/tests -q`
Expected: FAIL - no module named `fbc_core`.

- [ ] **Step 3: Implement the extension and the Python surface**

`crates/python/Cargo.toml` is a `cdylib` named `_core` with `publish = false` and `pyo3 = { version = "0.27", features = ["abi3-py314", "extension-module"] }`. `pyproject.toml` uses `requires = ["maturin>=1.16,<2"]`, `build-backend = "maturin"`, `[tool.maturin]` with `python-source = "python"` and `module-name = "fbc_core._core"`, following `pyproject.toml` of `sbmlsim-core`. The Rust side exposes `run_json` and nothing else; the shaping into keyword arguments and the exception belong in `__init__.py`, where they are readable.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `uv run pytest python/tests -q`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(python): the pyo3 bindings, published as fbc_core"
```

---

### Task 4: `crates/wasm`

**Files:**
- Create: `crates/wasm/Cargo.toml`, `crates/wasm/src/lib.rs`
- Test: `crates/wasm/tests/wasm.rs`

**Interfaces:**
- Consumes: `fbc-core-abi`'s `run_json`.
- Produces, following `crates/wasm` of `sbmlsim-core`: `#[unsafe(no_mangle)] pub unsafe extern "C" fn allocate(len: usize) -> *mut u8`, `deallocate(pointer: *mut u8, len: usize)`, and `run(model: *const u8, model_len: usize, request: *const u8, request_len: usize, out_len: *mut usize) -> *mut u8`, which writes the response JSON into a fresh buffer and its length through `out_len`. A zero length gives the null pointer, and so does a buffer that cannot be allocated.

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn a_request_through_module_memory_answers() {
    // exercised natively: the pointers are the same code the module exports
    let out = call(MODEL_TEXT, r#"{"algorithm":"fba"}"#);
    assert!(out.contains("0.87392150696843"));
}

#[test]
fn allocating_nothing_gives_the_null_pointer() {
    // Review Focus 3
    assert!(unsafe { allocate(0) }.is_null());
}

#[test]
fn deallocating_the_null_pointer_is_ignored() {
    unsafe { deallocate(std::ptr::null_mut(), 0) };
}

#[test]
fn an_error_comes_back_as_json_and_not_as_a_trap() {
    // Review Focus 1 and 4: a trap would take the whole module down
    assert!(call(MODEL_TEXT, "not json").contains("error"));
}

#[test]
fn the_response_length_is_written_through_the_out_pointer() { }
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cargo test -p fbc-core-wasm`
Expected: the crate does not build.

- [ ] **Step 3: Implement the entry points**

`crate-type = ["cdylib", "rlib"]`, so the same code is testable natively and exported from the module. Use `std::alloc` with a byte layout, as `sbmlsim-core` does.

- [ ] **Step 4: Run the tests, natively and in wasm**

Run: `cargo test -p fbc-core-wasm && cargo test -p fbc-core-wasm --target wasm32-wasip1 && cargo build -p fbc-core-wasm --release --target wasm32-unknown-unknown`
Expected: 5 passed twice, and a `.wasm` is produced. Record its size.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(wasm): the module entry points, JSON through module memory"
```

---

### Task 5: the JavaScript wrapper

**Files:**
- Create: `js/fbc-core.mjs`, `js/package.json`, `js/test/wrapper.test.mjs`, `js/build.mjs`

**Interfaces:**
- Consumes: the `.wasm` of Task 4.
- Produces: `export async function load(wasmBytesOrUrl)` giving `{ fba, fva, reactionDeletion, geneDeletion, frog }`, each taking the model text and returning the parsed response's `ok` value, and each **throwing an `FbcCoreError` with the message** on an error outcome, so the JavaScript surface matches the Python one. `js/build.mjs` copies the release `.wasm` beside the wrapper.

- [ ] **Step 1: Write the failing test** in `js/test/wrapper.test.mjs`

```javascript
test("the growth rate matches cobrapy", async () => {
  const core = await load(wasmBytes());
  const objective = await core.fba(modelText());
  assert.ok(Math.abs(objective[0].value - 0.8739215069684303) < 1e-9);
});

test("the four tables come back whole", async () => { /* 1, 95, 95, 137 */ });

test("an unknown reaction throws with its name", async () => { /* Review Focus 4 */ });

test("two loads of one module give identical output", async () => { /* determinism */ });
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test js/test/`
Expected: FAIL - `js/fbc-core.mjs` does not exist.

- [ ] **Step 3: Implement the wrapper**

`WebAssembly.instantiate` of the bytes, with text encoded through `TextEncoder` into `allocate`d memory and the response read back and `deallocate`d. No import object beyond what the module needs, which is nothing: there is no `wasm-bindgen` and no JavaScript glue to generate.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `node --test js/test/`
Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(js): the wrapper over the wasm module"
```

---

### Task 6: the page, and the test that it is a page

**Files:**
- Create: `docs/demo/index.html`, `docs/demo/demo.mjs`
- Create: `js/test/page.test.mjs`, and the Playwright configuration it needs

**Interfaces:**
- Consumes: `js/fbc-core.mjs` and the `.wasm`, both vendored into `docs/demo/` by `js/build.mjs`.
- Produces: a page that loads the module, runs the light benchmark of stage 2a over `e_coli_core` and shows the four tables and the timings; and a test that drives it in headless chromium.

**This task is the browser requirement.** The spec is explicit that it is a test and not a demo: if the light benchmark cannot run in the page, the step is not done.

- [ ] **Step 1: Write the failing test** in `js/test/page.test.mjs`

```javascript
test("the page runs the light benchmark client-side", async () => {
  const requests = [];
  page.on("request", r => requests.push(r.url()));
  await page.goto(url);
  await page.waitForSelector("[data-done]");

  // the numbers are the engine's, in a real page
  const growth = Number(await page.getAttribute("[data-growth]", "data-growth"));
  assert.ok(Math.abs(growth - 0.8739215069684303) < 1e-9);
  assert.equal(await page.getAttribute("[data-gene-rows]", "data-gene-rows"), "137");

  // Review Focus 5: nothing is fetched once the page and the module have loaded
  const afterLoad = requests.filter(u => !u.startsWith(url) && !u.endsWith(".wasm")
    && !u.endsWith(".mjs") && !u.endsWith(".html"));
  assert.deepEqual(afterLoad, [], `the page fetched ${afterLoad}`);
});

test("the page needs no cross-origin isolation", async () => {
  // served from a plain static server with no COOP or COEP headers, which is what a person
  // dropping these files on a web host gets
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx playwright test js/test/page.test.mjs`
Expected: FAIL - the page does not exist.

- [ ] **Step 3: Build the page**

The model is inlined or vendored beside the page, never fetched from a third party: no network call after load is the requirement, and that includes the model. The page runs the benchmark in a worker or after a paint so the first render is not blocked, writes the growth rate and the row counts into `data-` attributes for the test to read, and shows the timings next to cobrapy's 6.51 ms warm baseline.

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx playwright test js/test/page.test.mjs`
Expected: 2 passed.

- [ ] **Step 5: Record what the page measures**

Put the browser timings in `README.md` beside the native and cobrapy figures. The Stage 0 spike measured wasm at 2.3x native; a number far from that is a finding to investigate, not a number to accept.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(demo): the light benchmark in a page, and the test that it runs there"
```

---

### Task 7: the wheels, the npm package and CI

**Files:**
- Create: `.github/workflows/publish.yml`
- Modify: `.github/workflows/ci.yml` (the Node, Playwright and Python steps)
- Modify: `README.md` (installing and using it)
- Create: `release-notes/0.1.0.md`

- [ ] **Step 1: Extend CI and watch it fail on a green tree**

Add to `ci.yml`: `uv run pytest python/tests -q` after a `maturin develop`, `node --test js/test/`, and `npx playwright test`. Push and read the run.
Expected: the new steps run, and any that fails is a real gap in the task above it, to be fixed before going on.

- [ ] **Step 2: Write `publish.yml`**

Jobs: `check` (the whole of CI), then `wheels` over the five targets with `PyO3/maturin-action`, `sdist`, `npm` for `js/`, `pypi` with trusted publishing and attestations, and `github_release`. Follow `publish.yml` of `sbmlsim-core`, minus everything about SUNDIALS and the wasi-sdk: `fbc-core` has no C dependency, so the matrix is the simple case. `cargo publish` of the library crates is a manual step, as it is there.

- [ ] **Step 3: Verify the matrix without publishing**

Run: `npx -y gh-axi workflow run publish.yml -f dry_run=true` (add the input), and read the run.
Expected: five wheels and an sdist as artifacts, each named `fbc_core-0.1.0-cp314-abi3-<platform>.whl`, and nothing uploaded anywhere.

- [ ] **Step 4: Write the release notes and the README**

`release-notes/0.1.0.md` in prose: what the engine does, that it runs in the browser and what that was measured at, the three deliberate agreements with cobrapy from stage 2a, and that `fbc_core` is on PyPI for `fbc_curation` to depend on.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "ci: the wheels, the npm package and the full test matrix"
```

- [ ] **Step 6: Stop and ask**

The release itself - the tag, PyPI, npm, crates.io - is Matthias's to authorise, as every release in this family is. Report the dry run and wait.

---

## Notes for the executor

- **Stage 2a's deferred minors are worth clearing as you pass through them**, and two are in this plan's way: out-of-range indices panicking (Task 1 removes the exposure by taking identifiers, not indices) and the benchmark subsets being defined three times (Task 6 needs them in a fourth place, the page - put them in `crates/bench` and depend on it, or accept a fourth copy and say so).
- **`tables()` takes no subset**, so the page would run the full model where the benchmark runs ten reactions. Either add a subset parameter to `tables` or have the page call the four algorithms directly; the latter needs no change to `crates/frog`.
- **Do not add a flag that changes the solver settings.** `Method::Auto`, one thread, no racing: a caller that can change them can make a report that does not reproduce, which is the whole point of the engine.
- The cobrapy numbers every "matches cobrapy" assertion uses are in the Stage 0 result of the design and in stage 2a's tests: growth 0.8739215069684303, `G_b2276` 0.2117, `G_b0008` the wild type.
