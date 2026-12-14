"""Test the fbc_curation on the examples."""

from pathlib import Path

from pymetadata.omex import Omex

from fbc_curation import FROG_PATH_PREFIX, examples
from fbc_curation.frog import CuratorConstants


def test_e_coli_core(tmp_path: Path) -> None:
    """Test fbc_curation."""
    omex_path = examples.run_example("e_coli_core.xml", output_dir=tmp_path)
    omex = Omex.from_omex(omex_path)
    report_dir = tmp_path / "reports"
    omex.to_directory(report_dir)

    for curator_key in ["cobrapy", "fbc-core"]:
        base_path = report_dir / FROG_PATH_PREFIX / curator_key
        assert Path.exists(base_path / CuratorConstants.OBJECTIVE_FILENAME)
        assert Path.exists(base_path / CuratorConstants.FVA_FILENAME)
        assert Path.exists(base_path / CuratorConstants.REACTION_DELETION_FILENAME)
        assert Path.exists(base_path / CuratorConstants.GENE_DELETION_FILENAME)
