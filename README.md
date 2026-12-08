# fbc_curation: FROG analysis in Python

<img src="https://raw.githubusercontent.com/matthiaskoenig/fbc_curation/develop/docs/images/icon/frog_icon_mirror-100x80-300dpi.png" alt="FROG logo" align="left" width="100" />

[![GitHub Actions CI/CD Status](https://github.com/matthiaskoenig/fbc_curation/workflows/CI-CD/badge.svg)](https://github.com/matthiaskoenig/fbc_curation/actions/workflows/main.yml)
[![PyPI Version](https://img.shields.io/pypi/v/fbc-curation.svg)](https://pypi.org/project/fbc_curation/)
[![Python Versions](https://img.shields.io/pypi/pyversions/fbc-curation.svg)](https://pypi.org/project/fbc_curation/)
[![License: MIT](https://img.shields.io/pypi/l/fbc-curation.svg)](http://opensource.org/licenses/MIT)
[![Zenodo DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.3708271.svg)](https://doi.org/10.5281/zenodo.3708271)

The project `fbc_curation` implements the FROG analysis for reproducibility of constraint-based models in Python. FROG can be run

- programmatically in Python
- using the `runfrog` command line tool available in this package
- in a browser, with no installation and nothing leaving the machine, at the website <https://runfrog.de>

The FROG analysis creates standardized reference files for a given constraint-based computational model.
The FROG files can be used in the model curation process for validating model behavior,
e.g., when submitting the model to [BioModels](https://www.ebi.ac.uk/biomodels/curation/fbc).

`fbc_curation` provides two implementations of FROG using

- [`cobrapy`](https://github.com/opencobra/cobrapy) - Constraint-Based Reconstruction and Analysis in Python
- [`fbc-core`](https://github.com/matthiaskoenig/fbc-core) - a Rust engine for the SBML `fbc` package, which also runs in the browser

For more information see the following resources:

- **Website**: https://matthiaskoenig.github.io/fbc_curation/
- **Documentation**: https://matthiaskoenig.github.io/fbc_curation/docs/
- **FROG format**: [FROG version 1](https://fbc-curation.readthedocs.io/en/latest/reference_files.html)
- **FROG JSON schema**: [`frog-schema-version-1.json`](https://raw.githubusercontent.com/matthiaskoenig/fbc_curation/develop/src/fbc_curation/resources/schema/frog-schema-version-1.json)
- **Code**: https://github.com/matthiaskoenig/fbc_curation
- **Code Website**: https://github.com/matthiaskoenig/runfrog
- **FROG BioModels submission**: https://www.ebi.ac.uk/biomodels/curation/fbc

If you have any questions or issues please [open an issue](https://github.com/matthiaskoenig/fbc_curation/issues).

## How to cite

If you use `fbc_curation` or `runfrog` please cite us via

[![Zenodo DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.3708271.svg)](https://doi.org/10.5281/zenodo.3597770)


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

### LP solver

The reports are created with the LP solver which is configured in cobrapy, by
default GLPK. The solver is reported in `metadata.json`. To use HiGHS install

```bash
uv tool install "fbc-curation[highs]"
```

or, with pip:

```bash
pip install fbc-curation[highs]
```

and configure it before the FROG analysis:

```python
import cobra

cobra.Configuration().solver = "hybrid"
```

## Run FROG

### Command line tool

After installation, FROG analysis can be performed using the `runfrog` command line tool:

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

### Website

FROG runs in the browser at <https://runfrog.de>, with nothing to install and nothing
leaving the machine. See [the website](docs/website.md) for what it offers.

### Python

To run FROG programmatically via Python use the `run_frog` function:

```python
from fbc_curation.worker import run_frog

run_frog(model_path, omex_path)
```

Here is a complete example with comparison of the FROG results:

```python
"""FROG example using `fbc_curation`."""
from pathlib import Path

from fbc_curation.compare import FrogComparison
from fbc_curation.worker import run_frog


def create_frog(model_path: Path, omex_path: Path) -> None:
    """Create FROG report and write OMEX for given model."""

    # create FROG and write to COMBINE archive
    run_frog(
        source_path=model_path,
        omex_path=omex_path,
    )

    # compare FROG results in created COMBINE archive
    model_reports = FrogComparison.read_reports_from_omex(omex_path=omex_path)
    for _, reports in model_reports.items():
        FrogComparison.compare_reports(reports=reports)


if __name__ == "__main__":
    base_path = Path(".")
    create_frog(
        model_path=base_path / "e_coli_core.xml",
        omex_path=base_path / "e_coli_core_FROG.omex",
    )
```

Typical output of a FROG analysis is shown below:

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

## License
- Source Code: [MIT](https://opensource.org/license/MIT)
- Documentation: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Funding

Matthias König (MK) was supported by the Federal Ministry of Education and Research (BMBF, Germany) within the research network Systems Medicine of the Liver (LiSyM, grant number 031L0054). MK is supported by the Federal Ministry of Education and Research (BMBF, Germany) within ATLAS by grant number 031L0304B and by the German Research Foundation (DFG) within the Research Unit Program FOR 5151 QuaLiPerF (Quantifying Liver Perfusion-Function Relationship in Complex Resection - A Systems Medicine Approach) by grant number 436883643 and by grant number 465194077 (Priority Programme SPP 2311, Subproject SimLivA).

© 2020–2025 Matthias König
