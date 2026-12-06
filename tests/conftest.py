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
