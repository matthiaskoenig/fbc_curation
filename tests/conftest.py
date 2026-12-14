"""Configuration for pytest."""

from pathlib import Path
from typing import Dict

import pytest

from fbc_curation import EXAMPLE_DIR


@pytest.fixture(scope="session")
def celery_config() -> Dict[str, str]:
    """Celery configuration fixture."""
    return {"broker_url": "amqp://", "result_backend": "redis://"}


@pytest.fixture
def ecoli_sbml_path() -> Path:
    """Path to Ecoli core SBML model."""
    return EXAMPLE_DIR / "models" / "e_coli_core.xml"


@pytest.fixture
def ecoli_omex_path() -> Path:
    """Path to the COMBINE archive of the Ecoli core model."""
    return EXAMPLE_DIR / "models" / "e_coli_core.omex"


@pytest.fixture
def ecoli_infeasible_path(tmp_path: Path) -> Path:
    """Ecoli core SBML model with infeasible objective (ATPM >= 500)."""
    import libsbml

    doc = libsbml.readSBMLFromFile(str(EXAMPLE_DIR / "models" / "e_coli_core.xml"))
    model: libsbml.Model = doc.getModel()
    bound_id = model.getReaction("R_ATPM").getPlugin("fbc").getLowerFluxBound()
    model.getParameter(bound_id).setValue(500.0)
    path = tmp_path / "e_coli_core_infeasible.xml"
    libsbml.writeSBMLToFile(doc, str(path))
    return path


@pytest.fixture
def ecoli_multiobjective_path(tmp_path: Path) -> Path:
    """Ecoli core SBML model with additional objective 'obj_acetate'."""
    import libsbml

    doc = libsbml.readSBMLFromFile(str(EXAMPLE_DIR / "models" / "e_coli_core.xml"))
    fbc_model: libsbml.FbcModelPlugin = doc.getModel().getPlugin("fbc")
    objective: libsbml.Objective = fbc_model.createObjective()
    objective.setId("obj_acetate")
    objective.setType("maximize")
    flux_objective = objective.createFluxObjective()
    flux_objective.setReaction("R_EX_ac_e")
    flux_objective.setCoefficient(1.0)
    path = tmp_path / "e_coli_core_multiobjective.xml"
    libsbml.writeSBMLToFile(doc, str(path))
    return path
