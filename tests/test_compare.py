"""Test comparison of FROG reports."""

import json
from pathlib import Path

import pytest
from pymetadata.omex import ManifestEntry, Omex

from fbc_curation import EXAMPLE_DIR
from fbc_curation.compare import FrogComparison
from fbc_curation.curator.cobrapy_curator import CuratorCobrapy
from fbc_curation.frog import FrogReport, StatusCode


report: FrogReport = CuratorCobrapy(
    model_path=EXAMPLE_DIR / "models" / "e_coli_core.xml",
    frog_id="1234",
    curators=[],
).run()


def outcome(report2: FrogReport) -> str:
    """Compare report2 against the report."""
    return FrogComparison.outcome(FrogComparison.compare_pair(report, report2))


def test_is_close() -> None:
    """Test tolerances of the FROG specification."""
    assert FrogComparison.is_close(1.0, 1.0 + 0.9e-4)
    assert not FrogComparison.is_close(1.0, 1.0 + 1.1e-4)
    assert FrogComparison.is_close(0.0, 0.9e-6)
    assert not FrogComparison.is_close(0.0, 1.1e-6)


def test_compare_equal() -> None:
    """Test that equal reports are reproducible."""
    assert outcome(report.model_copy(deep=True)) == FrogComparison.REPRODUCIBLE


def test_compare_missing_entry() -> None:
    """Test that entries are matched by key and missing entries are errors."""
    report2 = report.model_copy(deep=True)
    del report2.fva.fva[0]
    messages = FrogComparison.compare_pair(report, report2)
    assert [m[0] for m in messages] == ["error"]


def test_compare_value() -> None:
    """Test that a relative difference of 5e-4 is not reproducible."""
    report2 = report.model_copy(deep=True)
    objective = report2.objectives.objectives[0]
    assert objective.value is not None
    objective.value *= 1.0005
    assert outcome(report2) == FrogComparison.NOT_REPRODUCIBLE


def test_compare_status() -> None:
    """Test that a different status is not reproducible."""
    report2 = report.model_copy(deep=True)
    # Not deletions[0]: whether a given reaction's deletion comes back optimal is the
    # solver's answer, and it differs between environments. A deletion that was already
    # infeasible would make the change below a no-op, and the test would then assert that
    # two identical reports are not reproducible.
    deletion = next(
        d
        for d in report2.reaction_deletions.deletions
        if d.status == StatusCode.OPTIMAL
    )
    deletion.status = StatusCode.INFEASIBLE
    deletion.value = None
    assert outcome(report2) == FrogComparison.NOT_REPRODUCIBLE


def test_compare_reference_flux() -> None:
    """Test that a reference flux outside of the FVA range is an error."""
    report2 = report.model_copy(deep=True)
    fva = report2.fva.fva[0]
    assert fva.maximum is not None
    fva.flux = fva.maximum + 1.0
    assert outcome(report2) == FrogComparison.NOT_REPRODUCIBLE


def test_compare_metadata() -> None:
    """Test that a different model hash gives a warning."""
    report2 = report.model_copy(deep=True)
    report2.metadata.model_md5 = "0" * 32
    assert outcome(report2) == FrogComparison.REPRODUCIBLE_WITH_WARNINGS


def test_compare_tsv_without_frog_id(tmp_path: Path) -> None:
    """Test comparison of TSV reports without the optional frog_id."""
    for key in ["report1", "report2"]:
        report.to_tsv(tmp_path / key)
        path = tmp_path / key / "metadata.json"
        d = json.loads(path.read_text())
        del d["frog_id"]
        path.write_text(json.dumps(d))

    model_reports = FrogComparison.read_reports_from_paths(
        [tmp_path / "report1", tmp_path / "report2"]
    )
    reports = model_reports["e_coli_core.xml"]
    assert len(reports) == 2
    assert FrogComparison.compare_reports(reports)


def test_archive_comparison_reads_only_report_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Comparing reports must not unpack unrelated model data or attachments."""
    attachment = tmp_path / "attachment.bin"
    attachment.write_bytes(b"unrelated payload")
    archive_path = tmp_path / "reports.omex"
    with Omex() as omex:
        report.add_to_omex(omex, location_prefix="./FROG/test/")
        omex.add_entry(
            entry_path=attachment,
            entry=ManifestEntry(
                location="./attachment.bin", format="application/octet-stream"
            ),
        )
        omex.to_omex(archive_path)

    extracted: list[str] = []
    original = Omex.get_path

    def get_path(omex: Omex, location: str) -> Path:
        extracted.append(location)
        return original(omex, location)

    monkeypatch.setattr(Omex, "get_path", get_path)
    reports = FrogComparison.read_reports_from_omex(archive_path)
    assert reports
    assert not any(location.endswith("attachment.bin") for location in extracted)
    for model_reports in reports.values():
        for loaded in model_reports.values():
            assert outcome(loaded) == FrogComparison.REPRODUCIBLE
