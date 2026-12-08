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

With [uv](https://docs.astral.sh/uv/), which needs no virtual environment of your own and
fetches a matching Python if you have none:

```bash
uv tool install fbc-curation
```

That puts `runfrog` on your path. To run it once without installing anything:

```bash
uvx --from fbc-curation runfrog -i e_coli_core.xml -o e_coli_core_FROG.omex
```

With pip, into an environment of your own:

```bash
pip install fbc-curation
```

## Run FROG

```bash
runfrog -i e_coli_core.xml -o e_coli_core_FROG.omex
```

That runs both implementations, `cobrapy` and `fbc-core`, and compares them, so one command
tells you whether the model is reproducible.

For the options, the output it prints, running FROG from Python, and choosing an LP solver,
see the documentation:

- [Website](https://matthiaskoenig.github.io/fbc_curation/docs/website/)
- [Command line tool](https://matthiaskoenig.github.io/fbc_curation/docs/cli/)
- [Python](https://matthiaskoenig.github.io/fbc_curation/docs/python/)
- [LP solvers](https://matthiaskoenig.github.io/fbc_curation/docs/solvers/)

## License
- Source Code: [MIT](https://opensource.org/license/MIT)
- Documentation: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Funding

Matthias König (MK) was supported by the Federal Ministry of Education and Research (BMBF, Germany) within the research network Systems Medicine of the Liver (LiSyM, grant number 031L0054). MK is supported by the Federal Ministry of Education and Research (BMBF, Germany) within ATLAS by grant number 031L0304B and by the German Research Foundation (DFG) within the Research Unit Program FOR 5151 QuaLiPerF (Quantifying Liver Perfusion-Function Relationship in Complex Resection - A Systems Medicine Approach) by grant number 436883643 and by grant number 465194077 (Priority Programme SPP 2311, Subproject SimLivA).

© 2020–2025 Matthias König
