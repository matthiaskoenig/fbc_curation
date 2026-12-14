"""Test metadata."""

import json
import os
import platform
from datetime import date
from pathlib import Path

import pytest

from fbc_curation.frog import FrogMetaData, Tool


def test_frog_metadata() -> None:
    """Test metadata."""
    from cobra import __version__ as cobra_version
    from swiglpk import GLP_MAJOR_VERSION, GLP_MINOR_VERSION

    from fbc_curation import EXAMPLE_DIR, __citation__, __software__, __version__

    ecoli_path = EXAMPLE_DIR / "models" / "e_coli_core.xml"
    metadata = FrogMetaData(
        frog_id="8743b52063cd84097a65d1633f5c74f5",
        frog_date=date(year=2021, month=10, day=11),
        frog_version="1.0",
        software={
            "frog": Tool(
                name=__software__,
                version=__version__,
                url=__citation__,
            ),
            "cobrapy": Tool(
                name="cobrapy",
                version=cobra_version,
                url="https://github.com/opencobra/cobrapy",
            ),
            "solver": Tool(
                name="glpk",
                version=f"{GLP_MAJOR_VERSION}.{GLP_MINOR_VERSION}",
                url=None,
            ),
        },
        environment=f"{os.name}, {platform.system()}, {platform.release()}",
        model_filename=ecoli_path.name,
        model_md5=FrogMetaData.md5_for_path(ecoli_path),
    )
    assert metadata


def test_frog_metadata_json(tmp_path: Path) -> None:
    """Test metadata.json has the properties of the FROG metadata schema."""
    from fbc_curation import EXAMPLE_DIR
    from fbc_curation.curator.cobrapy_curator import CuratorCobrapy

    ecoli_path = EXAMPLE_DIR / "models" / "e_coli_core.xml"
    curator = CuratorCobrapy(model_path=ecoli_path, frog_id="frog", curators=[])
    report = curator.run()
    report.to_tsv(tmp_path)
    with open(tmp_path / "metadata.json") as f_json:
        d = json.load(f_json)

    required = {
        "frog_version",
        "model_filename",
        "model_md5",
        "software",
        "environment",
    }
    optional = {
        "frog_id",
        "frog_date",
        "model_sha256",
        "model_file_url",
        "model_development_url",
        "model_reproducibility_url",
        "model_version",
    }
    assert required <= set(d) <= required | optional
    assert d["model_filename"] == "e_coli_core.xml"
    assert {"frog", "solver"} <= set(d["software"])
    # optional properties may be missing in reports of other tools
    del d["frog_id"]
    assert FrogMetaData(**d)
    for tool in d["software"].values():
        assert {"name", "version"} <= set(tool) <= {"name", "version", "url"}
        assert all(isinstance(value, str) for value in tool.values())


def test_solver_tool() -> None:
    """Test that the solver configured in cobrapy is reported."""
    import cobra
    from cobra.util.solver import solvers

    from fbc_curation.curator import Curator

    configuration = cobra.Configuration()
    solver = configuration.solver
    try:
        assert Curator.solver_tool().name == "glpk"
        # the HiGHS interface requires optlang with `highs_interface`
        if "hybrid" not in solvers:
            pytest.skip("cobrapy has no 'hybrid' (HiGHS) solver interface")
        configuration.solver = "hybrid"
        assert Curator.solver_tool().name == "highs"
    finally:
        configuration.solver = solver
