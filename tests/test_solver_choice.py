"""The solver a FROG report was produced over is chosen, not inherited.

Issue #63: the solver was never set explicitly, so a report depended on whatever optlang
backend happened to be installed, and the metadata did not always name the one that ran.
"""

import json
import zipfile
from pathlib import Path
from typing import Any, Dict

import cobra
import pytest

from fbc_curation.curator import Curator
from fbc_curation.curator.cobrapy_curator import CuratorCobrapy
from fbc_curation.worker import frog_task, run_frog


MODEL = Path(__file__).parent.parent / (
    "src/fbc_curation/resources/examples/models/e_coli_core.xml"
)


def cobrapy_metadata(omex_path: Path) -> Dict[str, Any]:
    """The software block of the cobrapy report inside an archive."""
    with zipfile.ZipFile(omex_path) as archive:
        name = next(
            entry
            for entry in archive.namelist()
            if entry.endswith("frog.json") and "cobrapy" in entry
        )
        report: Dict[str, Any] = json.loads(archive.read(name))
        software: Dict[str, Any] = report["metadata"]["software"]
    return software


class TestTheSolverIsChosen:
    """A report does not depend on what the environment happens to have installed."""

    def test_the_default_does_not_follow_the_ambient_configuration(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Two installations configured differently must still agree."""
        monkeypatch.setattr(cobra.Configuration(), "solver", "glpk_exact")
        assert Curator.resolve_solver(None) == "glpk"

    def test_the_default_is_a_solver_every_installation_has(self) -> None:
        """glpk arrives with cobrapy itself; highs and gurobi do not."""
        assert Curator.default_solver() == "glpk"

    def test_a_named_solver_is_used(self) -> None:
        curator = CuratorCobrapy(
            model_path=MODEL, frog_id="test", curators=[], solver="glpk_exact"
        )
        assert curator.solver_interface == "glpk_exact"

    def test_an_unknown_solver_is_refused_when_the_curator_is_made(self) -> None:
        with pytest.raises(ValueError, match="nosuchsolver"):
            CuratorCobrapy(
                model_path=MODEL, frog_id="test", curators=[], solver="nosuchsolver"
            )


class TestTheMetadataNamesTheSolverThatRan:
    """Issue #63: the metadata misled about which solver produced the numbers."""

    def test_glpk_exact_is_not_reported_as_glpk(self) -> None:
        """They are different solvers and give different numbers."""
        exact = Curator.solver_tool_for("glpk_exact")
        plain = Curator.solver_tool_for("glpk")
        assert exact.name != plain.name
        assert "exact" in exact.name

    def test_glpk_still_reports_its_own_version(self) -> None:
        assert Curator.solver_tool_for("glpk").version is not None


class TestTheSolverReachesTheUser:
    """The curator's solver is of no use if nothing can pass one to it."""

    def test_run_frog_takes_a_solver(self, tmp_path: Path) -> None:
        out = tmp_path / "r.omex"
        run_frog(source_path=MODEL, omex_path=out, solver="glpk_exact")
        assert cobrapy_metadata(out)["solver"]["name"] == "glpk-exact"

    def test_frog_task_takes_a_solver(self, tmp_path: Path) -> None:
        out = tmp_path / "r.omex"
        frog_task(
            source_path_str=str(MODEL), omex_path_str=str(out), solver="glpk_exact"
        )
        assert cobrapy_metadata(out)["solver"]["name"] == "glpk-exact"

    def test_the_report_names_the_default_solver_when_none_is_given(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """The ambient configuration must not reach the report."""
        monkeypatch.setattr(cobra.Configuration(), "solver", "glpk_exact")
        out = tmp_path / "r.omex"
        run_frog(source_path=MODEL, omex_path=out)
        assert cobrapy_metadata(out)["solver"]["name"] == "glpk"


class TestTheCommandLineOffersTheSolver:
    """A choice nothing can pass is no choice at all (issue #63)."""

    def test_the_help_names_the_option(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        import sys

        from fbc_curation.runfrog import main

        sys.argv = ["runfrog", "--help"]
        with pytest.raises(SystemExit):
            main()
        assert "--solver" in capsys.readouterr().out

    def test_an_unknown_solver_is_refused_before_any_work(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        import sys

        from fbc_curation.runfrog import main

        out = tmp_path / "r.omex"
        sys.argv = [
            "runfrog",
            "-i",
            str(MODEL),
            "-o",
            str(out),
            "--solver",
            "nosuchsolver",
        ]
        with pytest.raises(SystemExit):
            main()
        assert not out.exists()

    def test_the_named_solver_reaches_the_report(self, tmp_path: Path) -> None:
        import sys

        from fbc_curation.runfrog import main

        out = tmp_path / "r.omex"
        sys.argv = [
            "runfrog",
            "-i",
            str(MODEL),
            "-o",
            str(out),
            "--solver",
            "glpk_exact",
        ]
        main()
        assert cobrapy_metadata(out)["solver"]["name"] == "glpk-exact"
