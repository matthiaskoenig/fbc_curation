# The command line tool

`runfrog` creates a FROG report from an SBML model or a COMBINE archive and writes the
result as a COMBINE archive. It runs both implementations, `cobrapy` and `fbc-core`, and
compares them, so one command tells you whether the model is reproducible.

## Installation

`fbc_curation` is available from [PyPI](https://pypi.python.org/pypi/fbc-curation).

With [uv](https://docs.astral.sh/uv/), which needs no virtual environment of your own and
fetches a matching Python if you have none:

```bash
uv tool install fbc-curation
```

That puts `runfrog` on your path. To run it once without installing anything:

```bash
uvx --from fbc-curation runfrog -i e_coli_core.xml -o e_coli_core_FROG.omex
```

If you do not have uv yet:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

With pip, into an environment of your own:

```bash
pip install fbc-curation
```

## Usage

```bash
$ runfrog

──────────────────────────────────────────────────────────────────────────────────
🐸 FBC CURATION FROG ANALYSIS 🐸
Version 0.3.1 (https://github.com/matthiaskoenig/fbc_curation)
Citation https://doi.org/10.5281/zenodo.3708271
──────────────────────────────────────────────────────────────────────────────────
Required argument '--input' missing
Usage: runfrog [options]

Options:
  -h, --help            show this help message and exit
  -i INPUT_PATH, --input=INPUT_PATH
                        (required) path to COMBINE archive (OMEX) with SBML
                        model or an SBML model
  -o OUTPUT_PATH, --output=OUTPUT_PATH
                        (required) omex output path to write FROG
──────────────────────────────────────────────────────────────────────────────────
```

## Example

```bash
runfrog -i e_coli_core.xml -o e_coli_core.omex

──────────────────────────────────────────────────────────────────────────────────────────
🐸 FBC CURATION FROG ANALYSIS 🐸
Version 0.3.2 (https://github.com/matthiaskoenig/fbc_curation)
Citation https://doi.org/10.5281/zenodo.3708271
──────────────────────────────────────────────────────────────────────────────────────────
────────────────────────────────── FROG CuratorCobrapy ───────────────────────────────────
────────────────────────────────── FROG CuratorFbcCore ───────────────────────────────────
─────────────────────────────────────── Write OMEX ───────────────────────────────────────
─────────────────────────────── Comparison of FROGReports ────────────────────────────────
'cobrapy' vs 'cobrapy_tsv': FROG reproducible
'cobrapy' vs 'fbc-core': FROG reproducible
'cobrapy' vs 'fbc-core_tsv': FROG reproducible
'cobrapy_tsv' vs 'fbc-core': FROG reproducible
'cobrapy_tsv' vs 'fbc-core_tsv': FROG reproducible
'fbc-core' vs 'fbc-core_tsv': FROG reproducible
──────────────────────────────────────────────────────────────────────────────────────────
Reproducible: True
──────────────────────────────────────────────────────────────────────────────────────────
```

The `cobrapy` report is only available here, not in the browser: it needs a Python
interpreter and an LP solver of its own. Which solver that is, and how to change it, is in
[LP solvers](solvers.md).
