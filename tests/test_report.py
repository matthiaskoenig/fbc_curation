"""Testing result."""

from pathlib import Path
from typing import Any, Dict, List, Sequence

import libsbml
import pandas as pd
import pytest

from fbc_curation import EXAMPLE_DIR
from fbc_curation.compare import FrogComparison
from fbc_curation.curator.cobrapy_curator import Creator, CuratorCobrapy
from fbc_curation.curator.fbc_core_curator import CuratorFbcCore
from fbc_curation.frog import CuratorConstants, FrogReport


model_path: Path = EXAMPLE_DIR / "models" / "e_coli_core.xml"
frog_id: str = "1234"
curators = [
    Creator(
        familyName="König",
        givenName="Matthias",
    )
]
curator = CuratorCobrapy(model_path=model_path, frog_id=frog_id, curators=curators)
report: FrogReport = curator.run()
doc: libsbml.SBMLDocument = libsbml.readSBMLFromFile(str(model_path))
model: libsbml.Model = doc.getModel()


def test_objective_df() -> None:
    """Check objective."""
    dfs: Dict[str, pd.DataFrame] = report.to_dfs()
    df = dfs[CuratorConstants.OBJECTIVE_KEY]

    assert isinstance(df, pd.DataFrame)
    assert not df.empty

    obj_value = df["value"].values[0]
    assert obj_value > 0
    assert df["model"].values[0] == "e_coli_core.xml"

    status_codes = df.status.unique()
    assert len(status_codes) <= 2
    assert "optimal" in status_codes


def test_fva_df() -> None:
    """Check FVA DataFrame."""
    dfs: Dict[str, pd.DataFrame] = report.to_dfs()
    df = dfs[CuratorConstants.FVA_KEY]

    assert isinstance(df, pd.DataFrame)
    assert not df.empty

    assert len(df) == model.getNumReactions()

    status_codes = df.status.unique()
    assert len(status_codes) <= 2
    assert "optimal" in status_codes


@pytest.mark.parametrize("curator_class", [CuratorCobrapy, CuratorFbcCore])
def test_fva_reference_flux(curator_class: type) -> None:
    """Check that the FVA reference flux is the flux of the reaction."""
    fva_curator = curator_class(
        model_path=model_path, frog_id=frog_id, curators=curators
    )
    df = fva_curator.fva().to_df()
    flux = dict(zip(df.reaction, df.flux))
    assert flux["R_EX_glc__D_e"] == pytest.approx(-10.0)
    assert ((df.flux >= df.minimum - 1e-6) & (df.flux <= df.maximum + 1e-6)).all()


@pytest.mark.parametrize("curator_class", [CuratorCobrapy, CuratorFbcCore])
def test_infeasible_objective(curator_class: type, ecoli_infeasible_path: Path) -> None:
    """Check infeasible objective is reported without FVA entries."""
    infeasible_report: FrogReport = curator_class(
        model_path=ecoli_infeasible_path, frog_id=frog_id, curators=curators
    ).run()
    objective = infeasible_report.objectives.objectives[0]
    assert objective.status == "infeasible"
    assert objective.value is None
    assert infeasible_report.fva.fva == []


@pytest.mark.parametrize("curator_class", [CuratorCobrapy, CuratorFbcCore])
def test_multiple_objectives(
    curator_class: type, ecoli_multiobjective_path: Path
) -> None:
    """Check that all objectives of the model are reported."""
    multi_report: FrogReport = curator_class(
        model_path=ecoli_multiobjective_path, frog_id=frog_id, curators=curators
    ).run()
    values = {o.objective: o.value for o in multi_report.objectives.objectives}
    assert values == pytest.approx({"obj": 0.8739215, "obj_acetate": 20.0})
    tables: List[Sequence[Any]] = [
        multi_report.fva.fva,
        multi_report.reaction_deletions.deletions,
        multi_report.gene_deletions.deletions,
    ]
    for table in tables:
        assert {row.objective for row in table} == {"obj", "obj_acetate"}


def test_gene_deletion_df() -> None:
    """Check gene deletion."""
    dfs: Dict[str, pd.DataFrame] = report.to_dfs()
    df = dfs[CuratorConstants.GENE_DELETION_KEY]
    assert isinstance(df, pd.DataFrame)
    assert not df.empty

    fbc_model: libsbml.FbcModelPlugin = model.getPlugin("fbc")
    assert len(df) == fbc_model.getNumGeneProducts()

    status_codes = df.status.unique()
    assert len(status_codes) <= 2
    assert "optimal" in status_codes


def test_reaction_deletion_df(tmp_path: Path) -> None:
    """Check reaction deletion."""
    dfs: Dict[str, pd.DataFrame] = report.to_dfs()
    df: pd.DataFrame = dfs[CuratorConstants.REACTION_DELETION_KEY]
    assert isinstance(df, pd.DataFrame)
    assert not df.empty

    assert len(df) == model.getNumReactions()

    status_codes = df.status.unique()
    assert len(status_codes) <= 2
    assert "optimal" in status_codes


def test_report_write_read_tsv_equal(tmp_path: Path) -> None:
    """Test equality of report after writing/reading TSV."""
    report.to_tsv(tmp_path)
    report2 = FrogReport.from_tsv(tmp_path)

    assert FrogComparison.compare_reports({"report": report, "report2": report2})


def test_report_tsv_missing_values(tmp_path: Path) -> None:
    """Test that missing values are written as empty fields."""
    report.to_tsv(tmp_path)
    path = tmp_path / CuratorConstants.REACTION_DELETION_FILENAME
    rows = [line.split("\t") for line in path.read_text().splitlines()]
    infeasible = [row for row in rows if row[3] == "infeasible"]
    assert infeasible
    assert all(row[4] == "" for row in infeasible)


def test_report_tsv_header_no_genes(tmp_path: Path) -> None:
    """Test that the header is written for a table without entries."""
    no_genes_path = EXAMPLE_DIR / "models" / "e_coli_core_no_genes.xml"
    no_genes_report = CuratorCobrapy(
        model_path=no_genes_path, frog_id=frog_id, curators=curators
    ).run()
    no_genes_report.to_tsv(tmp_path)
    path = tmp_path / CuratorConstants.GENE_DELETION_FILENAME
    assert path.read_text().splitlines() == ["model\tobjective\tgene\tstatus\tvalue"]


def test_report_write_read_json_equal(tmp_path: Path) -> None:
    """Test equality of report after writing/reading JSON."""
    report.to_json(path=tmp_path / "frog.json")
    report2 = FrogReport.from_json(path=tmp_path / "frog.json")

    assert FrogComparison.compare_reports({"report": report, "report2": report2})


def test_report_json_creates_parent_and_reads_read_only_file(tmp_path: Path) -> None:
    """Reports can be written to new directories and read without write access."""
    path = tmp_path / "new" / "nested" / "frog.json"
    report.to_json(path)
    path.chmod(0o444)
    loaded = FrogReport.from_json(path)
    assert FrogComparison.outcome(FrogComparison.compare_pair(report, loaded)) == (
        FrogComparison.REPRODUCIBLE
    )


@pytest.mark.parametrize(
    "constant", ["NaN", "Infinity", "-Infinity", "1e9999", "-1e9999"]
)
def test_report_json_rejects_non_json_constants(tmp_path: Path, constant: str) -> None:
    """The safe decoder preserves rejection of nonstandard numeric tokens."""
    path = tmp_path / "frog.json"
    report.to_json(path)
    text = path.read_text()
    path.write_text(text[:-1] + f', "unexpected": {constant}' + "}")
    with pytest.raises(ValueError):
        FrogReport.from_json(path)

    report.to_tsv(tmp_path)
    metadata = tmp_path / CuratorConstants.METADATA_FILENAME
    text = metadata.read_text()
    metadata.write_text(text[:-1] + f', "unexpected": {constant}' + "}")
    with pytest.raises(ValueError):
        FrogReport.from_tsv(tmp_path)


def test_cobrapy_fva_failed_subproblem(monkeypatch: pytest.MonkeyPatch) -> None:
    """Check that a failing cobrapy FVA is solved subproblem by subproblem."""
    from cobra.exceptions import OptimizationError

    from fbc_curation.curator import cobrapy_curator

    def fva_failing(*args, **kwargs):  # type: ignore[no-untyped-def]
        raise OptimizationError("Solver status is 'undefined'.")

    df_reference = curator.fva().to_df()
    monkeypatch.setattr(cobrapy_curator, "flux_variability_analysis", fva_failing)
    df = curator.fva().to_df()
    assert (df.status == "optimal").all()
    assert df.minimum.values == pytest.approx(df_reference.minimum.values, abs=1e-6)
    assert df.maximum.values == pytest.approx(df_reference.maximum.values, abs=1e-6)
