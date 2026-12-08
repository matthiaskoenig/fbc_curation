"""HiGHS as the reference solver.

HiGHS is an established implementation of the simplex method, which is why it is what the
young pure-Rust solver behind fbc-core, `feasible`, is checked against here. cobrapy reaches
it through optlang's `hybrid` interface: that interface is HiGHS for linear and mixed integer
problems and OSQP for quadratic ones, and nothing FROG asks is quadratic.

The check is at the level of the FROG tables rather than of single linear programs. The same
model goes through the same four analyses twice, once over HiGHS and once over `feasible`, and
the two reports are compared with the tolerances of the FROG specification. Only the numbers
and the statuses have to agree: the metadata differs by construction, because the two reports
name different software and different solvers.
"""

from pathlib import Path
from typing import List

import pytest
from cobra.util.solver import solvers

from fbc_curation.compare import FrogComparison, Message
from fbc_curation.curator.cobrapy_curator import CuratorCobrapy
from fbc_curation.curator.fbc_core_curator import CuratorFbcCore
from fbc_curation.frog import FrogReport


requires_highs = pytest.mark.skipif(
    "hybrid" not in solvers,
    reason="optlang has no 'hybrid' (HiGHS) interface: install fbc_curation[highs]",
)


def highs_report(model_path: Path) -> FrogReport:
    """FROG report of the cobrapy curator over HiGHS."""
    return CuratorCobrapy(
        model_path=model_path, frog_id="highs", curators=[], solver="highs"
    ).run()


def feasible_report(model_path: Path) -> FrogReport:
    """FROG report of the fbc-core curator, which solves with `feasible`."""
    return CuratorFbcCore(model_path=model_path, frog_id="fbc-core", curators=[]).run()


def errors(report1: FrogReport, report2: FrogReport) -> List[Message]:
    """Compare two reports and keep only what the FROG specification calls an error."""
    return [m for m in FrogComparison.compare_pair(report1, report2) if m[0] == "error"]


@requires_highs
def test_solver_is_reported_as_highs(ecoli_sbml_path: Path) -> None:
    """A report made over HiGHS says so, rather than naming cobrapy's default solver."""
    curator = CuratorCobrapy(
        model_path=ecoli_sbml_path, frog_id="highs", curators=[], solver="highs"
    )
    solver = curator.set_metadata().software["solver"]
    assert solver.name == "highs"
    assert solver.version is not None


@requires_highs
def test_highs_agrees_with_feasible(ecoli_sbml_path: Path) -> None:
    """The reference solutions of HiGHS and the numbers of `feasible` agree."""
    highs, feasible = highs_report(ecoli_sbml_path), feasible_report(ecoli_sbml_path)
    # the agreement is only evidence if there is something in the tables to disagree about
    assert len(highs.fva.fva) == len(feasible.fva.fva) > 0
    assert len(highs.gene_deletions.deletions) > 0
    assert errors(highs, feasible) == []


@requires_highs
def test_highs_agrees_with_feasible_when_infeasible(
    ecoli_infeasible_path: Path,
) -> None:
    """The two solvers also agree about what has no solution."""
    assert (
        errors(
            highs_report(ecoli_infeasible_path), feasible_report(ecoli_infeasible_path)
        )
        == []
    )


def test_unknown_solver_is_refused(ecoli_sbml_path: Path) -> None:
    """A solver cobrapy has no interface for is refused when the curator is created."""
    with pytest.raises(ValueError, match="nonesuch"):
        CuratorCobrapy(
            model_path=ecoli_sbml_path, frog_id="1234", curators=[], solver="nonesuch"
        )
