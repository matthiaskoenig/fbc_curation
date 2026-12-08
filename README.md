# fbc_curation: FROG analysis in Python

<img src="https://raw.githubusercontent.com/matthiaskoenig/fbc_curation/develop/docs/images/icon/frog_icon_mirror-100x80-300dpi.png" alt="FROG logo" align="left" width="100" />

[![GitHub Actions CI/CD Status](https://github.com/matthiaskoenig/fbc_curation/workflows/CI-CD/badge.svg)](https://github.com/matthiaskoenig/fbc_curation/actions/workflows/main.yml)
[![PyPI Version](https://img.shields.io/pypi/v/fbc-curation.svg)](https://pypi.org/project/fbc_curation/)
[![Python Versions](https://img.shields.io/pypi/pyversions/fbc-curation.svg)](https://pypi.org/project/fbc_curation/)
[![License: MIT](https://img.shields.io/pypi/l/fbc-curation.svg)](http://opensource.org/licenses/MIT)
[![Zenodo DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.3708271.svg)](https://doi.org/10.5281/zenodo.3708271)
[![Documentation](https://img.shields.io/badge/docs-runfrog.de-2a9d4e.svg)](https://runfrog.de/docs/)

The project `fbc_curation` implements the FROG analysis for reproducibility of
constraint-based models. The FROG analysis creates standardized reference files for a given
constraint-based computational model, which can be used in the model curation process for
validating model behavior, e.g., when submitting the model to
[BioModels](https://www.ebi.ac.uk/biomodels/curation/fbc).

The code is available from <https://github.com/matthiaskoenig/fbc_curation>.

FROG can be run three ways, and the
**[documentation](https://runfrog.de/docs/)** describes each:

- **[Website](https://runfrog.de/docs/website/)** - in a browser at
  <https://runfrog.de>, with nothing to install and nothing leaving the machine.
- **[Command line tool](https://runfrog.de/docs/cli/)** - `runfrog`,
  which runs both implementations and compares them. Start here to install.
- **[Python](https://runfrog.de/docs/python/)** - programmatically,
  with `run_frog`.

The `fbc-core` implementation alone can also be run from
[Rust](https://runfrog.de/docs/rust/) and from [JavaScript](https://runfrog.de/docs/javascript/).

Two implementations produce the reports:
[`cobrapy`](https://github.com/opencobra/cobrapy), constraint-based reconstruction and analysis
in Python, and [`fbc-core`](https://github.com/matthiaskoenig/fbc-core), a Rust engine for the
SBML `fbc` package which also compiles to WebAssembly and so is what runs in the browser.
Which solver produced a report is recorded in the report; see
[LP solvers](https://runfrog.de/docs/solvers/).

## How to cite

If you use `fbc_curation` or `runfrog` please cite us via

[![Zenodo DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.3708271.svg)](https://doi.org/10.5281/zenodo.3708271)


## License
- Source Code: [MIT](https://opensource.org/license/MIT)
- Documentation: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Funding

Matthias König (MK) was supported by the Federal Ministry of Education and Research (BMBF, Germany) within the research network Systems Medicine of the Liver (LiSyM, grant number 031L0054). MK is supported by the Federal Ministry of Education and Research (BMBF, Germany) within ATLAS by grant number 031L0304B and by the German Research Foundation (DFG) within the Research Unit Program FOR 5151 QuaLiPerF (Quantifying Liver Perfusion-Function Relationship in Complex Resection - A Systems Medicine Approach) by grant number 436883643 and by grant number 465194077 (Priority Programme SPP 2311, Subproject SimLivA).

© 2020-2026 Matthias König
