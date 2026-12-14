"""Comparison of FROG results."""

import logging
import math
from pathlib import Path
from typing import Any, Dict, List, Tuple

import pandas as pd
from pymetadata.console import console
from rich import box
from rich.panel import Panel
from rich.table import Table
from pymetadata.omex import EntryFormat, Omex

from fbc_curation import EXAMPLE_DIR
from fbc_curation.frog import CuratorConstants, FrogMetaData, FrogReport

import sys

logger = logging.getLogger(__name__)

# comparison message: (severity, location, text)
Message = Tuple[str, str, str]


class FrogComparison:
    """FrogComparison.

    Class for comparing FROG reports. Allows to check if multiple FROGs
    give the same results.
    """

    # FROG spec "Treating numeric values": default tolerances
    absolute_tolerance: float = 1e-6
    relative_tolerance: float = 1e-4

    # FROG spec "Testing FROG report compatibility": comparison outcomes
    REPRODUCIBLE = "FROG reproducible"
    REPRODUCIBLE_WITH_WARNINGS = "FROG reproducible with warnings"
    NOT_REPRODUCIBLE = "Not reproducible"

    # FROG spec Table "Reporting severities": importance -> severity for
    # (required value, optional values both present, optional value missing)
    SEVERITY = {
        "reproducible": ("error", "error", "warning"),
        "consistent": ("warning", "warning", "info"),
        "informative": ("info", "info", "debug"),
    }
    # FROG spec Table "Comparison semantics of the FROG metadata file"
    METADATA_IMPORTANCE = {
        "frog_version": "consistent",
        "frog_id": "informative",
        "frog_date": "informative",
        "model_filename": "consistent",
        "model_md5": "consistent",
        "model_sha256": "consistent",
        "model_file_url": "informative",
        "model_development_url": "informative",
        "model_reproducibility_url": "informative",
        "model_version": "consistent",
        "environment": "informative",
        "software": "informative",
    }
    METADATA_REQUIRED = {
        "frog_version",
        "model_filename",
        "model_md5",
        "environment",
        "software",
    }
    # FROG spec Table "Comparison methods": comparison keys of the tables
    KEY_COLUMNS = {
        CuratorConstants.OBJECTIVE_KEY: ["objective"],
        CuratorConstants.FVA_KEY: ["objective", "reaction"],
        CuratorConstants.GENE_DELETION_KEY: ["objective", "gene"],
        CuratorConstants.REACTION_DELETION_KEY: ["objective", "reaction"],
    }

    @staticmethod
    def read_reports_from_omex(omex_path: Path) -> Dict[str, Dict[str, FrogReport]]:
        """Read all reports from JSON and TSVs.

        Returns dictionary of {model_location: ...}

        """
        reports: List[Tuple[str, FrogReport]] = []
        with Omex.from_omex(omex_path) as omex:
            for entry in omex.manifest.entries:
                if entry.format == EntryFormat.FROG_JSON_V1:
                    report = FrogReport.from_json(path=omex.get_path(entry.location))
                    reports.append((entry.location, report))
                elif entry.format == EntryFormat.FROG_METADATA_V1:
                    path = omex.get_path(entry.location).parent
                    # The archive reader materializes entries lazily. Only the four
                    # sibling tables are needed, not the models or other attachments.
                    parent = entry.location.rsplit("/", 1)[0]
                    for filename in (
                        CuratorConstants.OBJECTIVE_FILENAME,
                        CuratorConstants.FVA_FILENAME,
                        CuratorConstants.REACTION_DELETION_FILENAME,
                        CuratorConstants.GENE_DELETION_FILENAME,
                    ):
                        omex.get_path(f"{parent}/{filename}")
                    report = FrogReport.from_tsv(path)
                    reports.append((entry.location, report))

        if not reports:
            logger.warning(
                f"No FROG report in omex '{omex_path}'. The manifest must use the "
                f"FROG entry formats, e.g. '{EntryFormat.FROG_JSON_V1.value}'."
            )

        # get model reports per model
        model_reports: Dict[str, Dict[str, FrogReport]] = {}
        for location, report in reports:
            model_location = report.metadata.model_filename
            d = model_reports.get(model_location, {})
            # frog_id is optional in FROG metadata
            frog_id = report.metadata.frog_id or location
            if frog_id in d:
                logger.error(
                    f"duplicate FROG report: '{frog_id}' for '{model_location}'"
                )
            d[frog_id] = report
            model_reports[model_location] = d

        info = {loc: list(item.keys()) for loc, item in model_reports.items()}
        logger.info(f"Reports in omex:\n{info}")

        return model_reports

    @staticmethod
    def read_reports_from_paths(
        report_paths: List[Path],
    ) -> Dict[str, Dict[str, FrogReport]]:
        """Read all reports from TSVs.

        Returns dictionary of {model_location: ...}

        """
        # get model reports per model
        model_reports: Dict[str, Dict[str, FrogReport]] = {}
        for directory in report_paths:
            report = FrogReport.from_tsv(directory)
            model_location = report.metadata.model_filename
            d = model_reports.get(model_location, {})
            # frog_id is optional in FROG metadata
            frog_id = report.metadata.frog_id or str(directory)
            d[frog_id] = report
            model_reports[model_location] = d

        info = {loc: list(item.keys()) for loc, item in model_reports.items()}
        logger.info(f"Reports:\n{info}")

        return model_reports

    @staticmethod
    def is_close(a: float, b: float) -> bool:
        """Approximate equality (FROG spec "Treating numeric values").

        |a-b| < atol + rtol * max(|a|, |b|)
        """
        if math.isinf(a) or math.isinf(b):
            return a == b
        return abs(a - b) < (
            FrogComparison.absolute_tolerance
            + FrogComparison.relative_tolerance * max(abs(a), abs(b))
        )

    @staticmethod
    def in_range(x: float, minimum: float, maximum: float) -> bool:
        """Check that x is in [minimum, maximum] or close to one of the extrema."""
        return (
            minimum <= x <= maximum
            or FrogComparison.is_close(x, minimum)
            or FrogComparison.is_close(x, maximum)
        )

    @staticmethod
    def _missing(value: Any) -> bool:
        return value is None or (isinstance(value, float) and math.isnan(value))

    @staticmethod
    def compare_metadata(
        metadata1: FrogMetaData, metadata2: FrogMetaData
    ) -> List[Message]:
        """Compare metadata following the importance of the fields."""
        messages: List[Message] = []
        d1 = metadata1.model_dump(exclude_none=True)
        d2 = metadata2.model_dump(exclude_none=True)
        for key, importance in FrogComparison.METADATA_IMPORTANCE.items():
            v1, v2 = d1.get(key), d2.get(key)
            if v1 == v2:
                continue
            severities = FrogComparison.SEVERITY[importance]
            if key in FrogComparison.METADATA_REQUIRED:
                severity = severities[0]
            elif v1 is not None and v2 is not None:
                severity = severities[1]
            else:
                severity = severities[2]
            messages.append((severity, f"metadata.{key}", f"{v1!r} != {v2!r}"))
        return messages

    @staticmethod
    def compare_tables(key: str, df1: pd.DataFrame, df2: pd.DataFrame) -> List[Message]:
        """Compare the entries of two tables with equal comparison keys."""
        messages: List[Message] = []
        key_columns = FrogComparison.KEY_COLUMNS[key]
        if key == CuratorConstants.FVA_KEY:
            numeric = ["minimum", "maximum"]
        else:
            numeric = ["value"]
        rows1 = {tuple(r[k] for k in key_columns): r for r in df1.to_dict("records")}
        rows2 = {tuple(r[k] for k in key_columns): r for r in df2.to_dict("records")}
        for k in sorted(rows1.keys() ^ rows2.keys()):
            where = "first" if k in rows1 else "second"
            messages.append(("error", f"{key}{list(k)}", f"entry only in {where}"))

        for k in sorted(rows1.keys() & rows2.keys()):
            r1, r2 = rows1[k], rows2[k]
            location = f"{key}{list(k)}"
            if r1["status"] != r2["status"]:
                messages.append(
                    ("error", location, f"status {r1['status']} != {r2['status']}")
                )
            # numeric values are optional and reproducible
            for field in numeric:
                v1, v2 = r1[field], r2[field]
                m1, m2 = FrogComparison._missing(v1), FrogComparison._missing(v2)
                if m1 and m2:
                    continue
                if m1 or m2:
                    messages.append(("warning", location, f"{field} missing in one"))
                elif not FrogComparison.is_close(v1, v2):
                    messages.append(("error", location, f"{field} {v1} != {v2}"))

            if key == CuratorConstants.FVA_KEY:
                if r1["fraction_optimum"] != r2["fraction_optimum"]:
                    messages.append(
                        (
                            "error",
                            location,
                            f"fraction_optimum {r1['fraction_optimum']} != "
                            f"{r2['fraction_optimum']}",
                        )
                    )
                # FROG spec "Comparing reference flux solutions": reference flux
                # must be in the FVA range of the other and of its own report
                for flux_row, range_row, label in [
                    (r1, r2, "first in second"),
                    (r2, r1, "second in first"),
                    (r1, r1, "first in first"),
                    (r2, r2, "second in second"),
                ]:
                    flux = flux_row["flux"]
                    minimum, maximum = range_row["minimum"], range_row["maximum"]
                    values = [flux, minimum, maximum]
                    if any(FrogComparison._missing(v) for v in values):
                        continue
                    if not FrogComparison.in_range(flux, minimum, maximum):
                        messages.append(
                            (
                                "error",
                                location,
                                f"reference flux ({label}) {flux} outside "
                                f"[{minimum}, {maximum}]",
                            )
                        )
        return messages

    @staticmethod
    def compare_pair(report1: FrogReport, report2: FrogReport) -> List[Message]:
        """Compare two reports (FROG spec "Testing FROG report compatibility")."""
        messages = FrogComparison.compare_metadata(report1.metadata, report2.metadata)
        dfs1, dfs2 = report1.to_dfs(), report2.to_dfs()
        # the `model` column must be equal to `model_filename` of the report
        for report, dfs in [(report1, dfs1), (report2, dfs2)]:
            for key, df in dfs.items():
                if (df.model != report.metadata.model_filename).any():
                    messages.append(
                        ("error", key, "'model' column does not match model_filename")
                    )
        for key in FrogComparison.KEY_COLUMNS:
            messages.extend(FrogComparison.compare_tables(key, dfs1[key], dfs2[key]))
        return messages

    @staticmethod
    def outcome(messages: List[Message]) -> str:
        """Get comparison outcome from the maximum message severity."""
        severities = {m[0] for m in messages}
        if "error" in severities:
            return FrogComparison.NOT_REPRODUCIBLE
        if "warning" in severities:
            return FrogComparison.REPRODUCIBLE_WITH_WARNINGS
        return FrogComparison.REPRODUCIBLE

    @staticmethod
    def compare_reports(reports: Dict[str, FrogReport]) -> bool:
        """Compare reports pairwise.

        Returns True if no comparison is 'Not reproducible', i.e., all reports
        are FROG reproducible (possibly with warnings).
        """
        report_keys = list(reports.keys())
        reproducible = True
        table = Table(
            title="Comparison of FROG reports",
            title_style="bold",
            box=box.SIMPLE_HEAD,
            pad_edge=False,
        )
        table.add_column("report")
        table.add_column("against")
        table.add_column("outcome")
        # The errors and warnings of a pair are printed under the table rather than squeezed
        # into a cell: one of them is a sentence about a particular value, and a column wide
        # enough for it would leave the outcomes unreadable.
        notes: List[Tuple[str, str, str, str]] = []
        for p, key1 in enumerate(report_keys):
            for key2 in report_keys[p + 1 :]:
                messages = FrogComparison.compare_pair(reports[key1], reports[key2])
                for severity, location, text in messages:
                    if severity in {"error", "warning"}:
                        notes.append((severity, f"{key1} vs {key2}", location, text))
                outcome = FrogComparison.outcome(messages)
                table.add_row(key1, key2, _outcome_text(outcome))
                reproducible = reproducible and (
                    outcome != FrogComparison.NOT_REPRODUCIBLE
                )

        console.print(table)
        for severity, pair, location, text in notes:
            style = "red" if severity == "error" else "yellow"
            console.print(
                f"[{style}]{severity.upper()}[/{style}] {pair} {location}: {text}"
            )
        console.print(
            Panel(
                "[green]FROG reproducible[/green]"
                if reproducible
                else "[red]Not reproducible[/red]",
                border_style="green" if reproducible else "red",
                padding=(0, 2),
                expand=False,
            )
        )
        return reproducible


def _outcome_text(outcome: str) -> str:
    """The outcome of one pair, coloured by what it is.

    Green, yellow and red, which is the same reading the frontend gives the same three
    outcomes. Somebody who has seen one should not have to work out the other.
    """
    if outcome == FrogComparison.NOT_REPRODUCIBLE:
        return f"[red]{outcome}[/red]"
    if outcome == FrogComparison.REPRODUCIBLE_WITH_WARNINGS:
        return f"[yellow]{outcome}[/yellow]"
    return f"[green]{outcome}[/green]"


if __name__ == "__main__":
    # Read results and compare
    if len(sys.argv) < 3:
        # if no arg is given behave as before
        omex_path = EXAMPLE_DIR / "frogs" / "e_coli_core_FROG.omex"
        model_reports = FrogComparison.read_reports_from_omex(omex_path=omex_path)
    else:
        # otherwise build reports from given paths
        model_reports = FrogComparison.read_reports_from_paths(
            [Path(p) for p in sys.argv[1:]]
        )

    # then process as before
    for model_location, reports in model_reports.items():
        print(model_location)
        FrogComparison.compare_reports(reports)
