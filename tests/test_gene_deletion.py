"""Test gene deletions."""
from pathlib import Path

import pytest

from fbc_curation.curator import Curator
from fbc_curation.curator.cameo_curator import CuratorCameo
from fbc_curation.curator.cobrapy_curator import CuratorCobrapy


def test_knockout_reactions_for_genes(ecoli_sbml_path: Path) -> None:
    """Test that a gene knockout deletes the reactions whose GPR becomes false."""
    knockout_reactions = Curator._knockout_reactions_for_genes(ecoli_sbml_path)
    # nuoN is one subunit of the NADH dehydrogenase complex (AND)
    assert knockout_reactions["G_b2276"] == ["R_NADH16"]
    # talB has the isozyme talA (OR)
    assert knockout_reactions["G_b0008"] == []


def test_gene_deletion_cameo_cobrapy(ecoli_sbml_path: Path) -> None:
    """Test that cameo and cobrapy gene deletions agree."""
    values = {}
    for key, curator_class in [("cobrapy", CuratorCobrapy), ("cameo", CuratorCameo)]:
        curator = curator_class(model_path=ecoli_sbml_path, frog_id=key, curators=[])
        df = curator.gene_deletions().to_df()
        values[key] = dict(zip(df.gene, df.value))

    assert values["cameo"]["G_b2276"] < 0.5
    assert values["cameo"] == pytest.approx(values["cobrapy"], abs=1e-6, nan_ok=True)
