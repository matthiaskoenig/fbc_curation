# Rust

The [`fbc-core`](https://github.com/matthiaskoenig/fbc-core) implementation of FROG is a set of
Rust crates, and a Rust program can run a FROG analysis with them directly. It gives the four
tables of the `fbc-core` report; the comparison against `cobrapy` is what the
[command line tool](cli.md) and [Python](python.md) add on top.

The crates are not on crates.io yet, so a project depends on them from the repository:

```toml
[dependencies]
fbc-core-frog = { git = "https://github.com/matthiaskoenig/fbc-core" }
fbc-core-model = { git = "https://github.com/matthiaskoenig/fbc-core" }
sbmlsim-sbml = "0.73"
serde_json = "1"
```

```rust
use fbc_core_frog::tables;
use fbc_core_model::FbcModel;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let text = std::fs::read_to_string("e_coli_core.xml")?;
    let document = sbmlsim_sbml::read(&text)?;
    let model = FbcModel::from_sbml(&document.model)?;

    let model_id = document.model.id.clone().unwrap_or_default();
    let frog = tables(&model, &model_id, 1.0);
    println!("{}", serde_json::to_string_pretty(&frog)?);
    Ok(())
}
```

The whole example is
[`crates/frog/examples/frog.rs`](https://github.com/matthiaskoenig/fbc-core/blob/develop/crates/frog/examples/frog.rs)
in `fbc-core`, and the [Rust page](https://matthiaskoenig.github.io/fbc-core/rust/) of its
documentation describes what each crate offers.
