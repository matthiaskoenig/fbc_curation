"""Reading a model leaves libSBML usable for subsequent work in the process."""

from pathlib import Path

import libsbml
import pytest

from fbc_curation.curator.cobrapy_curator import CuratorCobrapy


def test_curator_preserves_sbml_document_constructor(ecoli_sbml_path: Path) -> None:
    """A library caller can create another document after creating a curator."""
    document_class = libsbml.SBMLDocument
    CuratorCobrapy(model_path=ecoli_sbml_path, frog_id="test", curators=[])
    assert libsbml.SBMLDocument is document_class
    assert libsbml.SBMLDocument(3, 1).getLevel() == 3


def test_missing_model_has_a_clear_error(tmp_path: Path) -> None:
    """Malformed input is rejected before dereferencing a missing model."""
    path = tmp_path / "missing.xml"
    path.write_text("<sbml/>")
    with pytest.raises(ValueError, match="No SBML model"):
        CuratorCobrapy(model_path=path, frog_id="test", curators=[])


def test_missing_active_objective_has_a_clear_error(
    ecoli_sbml_path: Path, tmp_path: Path
) -> None:
    """A document with FBC but no active objective is rejected explicitly."""
    doc = libsbml.readSBMLFromFile(str(ecoli_sbml_path))
    doc.getModel().getPlugin("fbc").unsetActiveObjectiveId()
    path = tmp_path / "no-objective.xml"
    libsbml.writeSBMLToFile(doc, str(path))
    with pytest.raises(ValueError, match="No active FBC objective"):
        CuratorCobrapy(model_path=path, frog_id="test", curators=[])
