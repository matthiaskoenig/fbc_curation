# Rust

The [`fbc-core`](https://github.com/matthiaskoenig/fbc-core) implementation of FROG is a set of
Rust crates, and a Rust program can run a FROG analysis with them directly. It gives the
`fbc-core` report - the four tables, and the record of what produced them as a COMBINE archive;
the comparison against `cobrapy` is what the [command line tool](cli.md) and
[Python](python.md) add on top.

The crates are not on crates.io yet, so a project depends on the repository, through one crate:

```toml
[dependencies]
fbc-core = { git = "https://github.com/matthiaskoenig/fbc-core" }
```

```rust
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let text = std::fs::read_to_string("e_coli_core.xml")?;

    // the four tables of a FROG report
    let tables = fbc_core::frog(&text)?;
    println!("{:?}", tables.objective[0].value);

    // the whole report, beside the model, as a COMBINE archive
    let options = fbc_core::ReportOptions::default();
    let archive = fbc_core::archive("e_coli_core.xml", &text, &tables, &options)?;
    std::fs::write("e_coli_core.omex", archive)?;
    Ok(())
}
```

The report's `metadata.json` names `fbc-core` and its solver with their versions, which a
program reads as `fbc_core::VERSION`, `fbc_core::SOLVER` and `fbc_core::SOLVER_VERSION`.

The whole example is
[`crates/core/examples/frog.rs`](https://github.com/matthiaskoenig/fbc-core/blob/develop/crates/core/examples/frog.rs)
in `fbc-core`, and the [Rust page](https://matthiaskoenig.github.io/fbc-core/rust/) of its
documentation describes what the crate offers.
