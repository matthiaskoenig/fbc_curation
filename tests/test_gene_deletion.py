"""Test gene deletions."""

from pathlib import Path

import pytest

from fbc_curation.curator import Curator
from fbc_curation.curator.cobrapy_curator import CuratorCobrapy
from fbc_curation.curator.fbc_core_curator import CuratorFbcCore


def test_knockout_reactions_for_genes(ecoli_sbml_path: Path) -> None:
    """Test that a gene knockout deletes the reactions whose GPR becomes false."""
    knockout_reactions = Curator._knockout_reactions_for_genes(ecoli_sbml_path)
    # nuoN is one subunit of the NADH dehydrogenase complex (AND)
    assert knockout_reactions["G_b2276"] == ["R_NADH16"]
    # talB has the isozyme talA (OR)
    assert knockout_reactions["G_b0008"] == []


def test_gene_deletion_fbc_core_cobrapy(ecoli_sbml_path: Path) -> None:
    """Test that fbc-core and cobrapy gene deletions agree.

    The two share no code and no solver, so agreement here is evidence rather than a
    tautology: this is the comparison a FROG report exists to make.
    """
    values = {}
    for key, curator_class in [
        ("cobrapy", CuratorCobrapy),
        ("fbc-core", CuratorFbcCore),
    ]:
        curator = curator_class(model_path=ecoli_sbml_path, frog_id=key, curators=[])
        df = curator.gene_deletions().to_df()
        values[key] = dict(zip(df.gene, df.value))

    # nuoN is one subunit of an AND complex, so deleting it costs growth
    assert values["fbc-core"]["G_b2276"] < 0.5
    # issue #108: a reaction with an empty GPR must not be knocked out by any gene, which
    # would have made every gene look like the wild type
    assert values["fbc-core"]["G_b0008"] == pytest.approx(
        values["cobrapy"]["G_b0008"], abs=1e-6
    )
    assert values["fbc-core"] == pytest.approx(values["cobrapy"], abs=1e-6, nan_ok=True)
