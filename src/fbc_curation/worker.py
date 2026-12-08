"""Worker.

Here the tasks are defined.
"""

import logging
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, Optional, Type, Union

from pymetadata.omex import EntryFormat, ManifestEntry, Omex

from fbc_curation import FROG_PATH_PREFIX
from fbc_curation.console import TASK_LABELS, NullProgress, RunProgress
from fbc_curation.curator import Curator
from fbc_curation.curator.cobrapy_curator import CuratorCobrapy
from fbc_curation.curator.fbc_core_curator import CuratorFbcCore
from fbc_curation.frog import FrogReport


logger = logging.getLogger(__name__)

#: The two arithmetics every FROG run does. The plan of a run counts tasks over these, so the
#: bar and the loop cannot disagree about how many there will be.
CURATOR_KEYS = ["cobrapy", "fbc-core"]


def run_frog(
    source_path: Path,
    omex_path: Path,
    solver: Optional[str] = None,
    progress: Optional[RunProgress] = None,
) -> None:
    """Create FROG report for given SBML or OMEX source.

    This function creates the FROG report and stores the results with the
    model in a COMBINE archive.

    :param source_path: Path for SBML model to create FROG for, or a COMBINE archive
      (omex) which contains an SBML model.
    :param omex_path: Path for COMBINE archive (omex) with FROG results. The content
      of the file will be overwritten!
    :param solver: LP solver the cobrapy report is produced over, named either by itself
      (`highs`) or by the optlang interface which provides it (`hybrid`). `None` is
      `Curator.default_solver()`. The fbc-core report always uses its own solver.
    """
    frog_task(
        source_path_str=str(source_path),
        omex_path_str=str(omex_path),
        solver=solver,
        progress=progress,
    )


def frog_task(
    source_path_str: str,
    omex_path_str: Optional[str] = None,
    solver: Optional[str] = None,
    progress: Optional[RunProgress] = None,
) -> Dict[str, Any]:
    """Run FROG task and create JSON for omex path.

    This function should not be called directly. Use the `run_frog` function
    instead. Path can be either Omex or an SBML file.

    :param omex_path_str: Path to OMEX for results.
    :param solver: LP solver for the cobrapy report; `None` is `Curator.default_solver()`.
    :param progress: told as each task starts and finishes; `None` reports nothing.
    """
    logger.info(f"Loading '{source_path_str}'")

    source_path = Path(source_path_str)
    if not source_path.exists():
        raise IOError(f"Path does not exist: '{source_path}'")
    if not source_path.is_file():
        raise IOError(f"Path is not a file: '{source_path}'")

    # move data for task

    if Omex.is_omex(source_path):
        omex = Omex().from_omex(source_path)
    else:
        # Path is SBML we create a new archive
        omex = Omex()
        omex.add_entry(
            entry_path=source_path,
            entry=ManifestEntry(
                location=f"./{source_path.name}", format=EntryFormat.SBML, master=True
            ),
        )

    content = {"manifest": omex.manifest.model_dump(), "frogs": {}}

    # What the run will do, counted before the first task starts, so the bar of the whole run
    # measures something that is known rather than something that is guessed.
    told = progress if progress is not None else NullProgress()
    told.plan(_task_count(omex))

    # Add FROG JSON for all SBML files
    entry: ManifestEntry
    for entry in omex.manifest.entries:
        if entry.is_sbml():
            # TODO: check that SBML model with FBC information

            report_dict = {}
            for curator_key in CURATOR_KEYS:
                sbml_path: Path = omex.get_path(entry.location)
                report: FrogReport = _frog_for_sbml(
                    source=sbml_path,
                    curator_key=curator_key,
                    solver=solver,
                    progress=progress,
                )

                # add FROG files to archive
                report.add_to_omex(
                    omex, location_prefix=f"./{FROG_PATH_PREFIX}/{curator_key}/"
                )

                # add JSON to response
                report_dict[curator_key] = report.model_dump()

            # store all reports for SBML entry
            content["frogs"][entry.location] = report_dict

    # save archive for download
    if omex_path_str is not None:
        logger.info(f"Writing '{omex_path_str}'")
        omex.to_omex(omex_path=Path(omex_path_str))

    return content


def _frog_for_sbml(
    source: Union[Path, str, bytes],
    curator_key: str,
    solver: Optional[str] = None,
    progress: Optional[RunProgress] = None,
) -> FrogReport:
    """Create FROGReport for given SBML source.

    Source is either path to SBML file or SBML string.
    """

    if isinstance(source, bytes):
        source = source.decode("utf-8")

    time_start = time.time()

    with tempfile.TemporaryDirectory() as f_tmp:
        if isinstance(source, Path):
            sbml_path = source
        elif isinstance(source, str):
            sbml_path = Path(f_tmp) / "model.sbml"
            with open(sbml_path, "w") as f_sbml:
                f_sbml.write(source)

        curator_class: Type[Curator]
        if curator_key == "cobrapy":
            curator_class = CuratorCobrapy
        elif curator_key == "fbc-core":
            curator_class = CuratorFbcCore
        else:
            raise ValueError(f"Unsupported curator: {curator_key}")

        # Only the cobrapy curator has a solver to choose: fbc-core carries its own,
        # compiled in, which is what makes the second report an independent check.
        extra = {"solver": solver} if curator_class is CuratorCobrapy else {}
        curator: Curator = curator_class(
            model_path=sbml_path,
            frog_id=curator_key,
            curators=[],
            **extra,
        )
        report: FrogReport = curator.run(progress=progress)

    time_elapsed = round(time.time() - time_start, 3)
    logger.info(f"FROG created in '{time_elapsed}' [s]")

    return report


def _task_count(omex: Omex) -> int:
    """How many tasks a FROG run over this archive will do.

    Four tasks for each objective of each SBML model, in each of the two arithmetics. The
    objectives are read from the model rather than assumed to be one: a model with two of them
    does twice the work, and a bar which did not know that would sit at half and stop.
    """
    tasks = 0
    for entry in omex.manifest.entries:
        if not entry.is_sbml():
            continue
        try:
            _, objective_ids, _ = Curator._read_objective_information(
                omex.get_path(entry.location)
            )
        except Exception:
            # Counting is not the run. A model this cannot read is still run, and reported
            # against a bar that was told one objective.
            objective_ids = ["objective"]
        tasks += len(TASK_LABELS) * len(objective_ids) * len(CURATOR_KEYS)
    return tasks
