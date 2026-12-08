"""What a run reports while it happens.

The number on the screen is the point of these tests. A bar which says a run is half done when
it is a quarter done is worse than no bar: somebody walks away from a genome scale model because
they read it, and the reading was wrong.
"""

import io
import logging
from contextlib import contextmanager
from pathlib import Path
from typing import Generator, List, Tuple

from pymetadata.omex import EntryFormat, ManifestEntry, Omex
from rich.console import Console
from rich.progress import Progress, SpinnerColumn, TextColumn, TimeElapsedColumn

from fbc_curation.console import (
    _OverallBar,
    TASK_LABELS,
    NullProgress,
    console_progress,
    setup_logging,
)
from fbc_curation.worker import CURATOR_KEYS, _task_count, run_frog


class _Handle:
    def __init__(self, recorder: "Recorder", name: str) -> None:
        self._recorder = recorder
        self._name = name

    def rows(self, count: int) -> None:
        self._recorder.rows.append((self._name, count))


class Recorder:
    """A progress which keeps what it was told, in the shape the curator calls."""

    def __init__(self) -> None:
        self.planned: List[int] = []
        self.tasks: List[Tuple[str, str]] = []
        self.rows: List[Tuple[str, int]] = []

    def plan(self, tasks: int) -> None:
        self.planned.append(tasks)

    @contextmanager
    def task(self, name: str, curator: str) -> Generator[_Handle, None, None]:
        self.tasks.append((name, curator))
        yield _Handle(self, name)


class TestWhatARunPlans:
    """The total of the bar, against the model it was read from."""

    def test_four_tasks_for_each_objective_of_each_arithmetic(
        self, ecoli_omex_path: Path
    ) -> None:
        # e_coli_core has one objective, so: four tasks, one objective, two arithmetics.
        count = _task_count(Omex().from_omex(ecoli_omex_path))
        assert count == len(TASK_LABELS) * 1 * len(CURATOR_KEYS)
        assert count == 8

    def test_an_archive_with_no_model_plans_nothing(self) -> None:
        assert _task_count(Omex()) == 0

    def test_a_second_objective_doubles_the_work(
        self, ecoli_multiobjective_path: Path, tmp_path: Path
    ) -> None:
        """A model with two objectives does twice as much, and the plan knows it.

        This is the case a plan that assumed one objective would get wrong, and it would get it
        wrong in the direction that matters: the bar would reach its end with half the run
        still to go.
        """
        omex = Omex()
        omex.add_entry(
            entry_path=ecoli_multiobjective_path,
            entry=ManifestEntry(
                location=f"./{ecoli_multiobjective_path.name}",
                format=EntryFormat.SBML,
                master=True,
            ),
        )
        assert _task_count(omex) == len(TASK_LABELS) * 2 * len(CURATOR_KEYS)
        assert _task_count(omex) == 16

    def test_the_plan_of_a_second_objective_is_what_the_run_does(
        self, ecoli_multiobjective_path: Path, tmp_path: Path
    ) -> None:
        recorder = Recorder()
        run_frog(
            source_path=ecoli_multiobjective_path,
            omex_path=tmp_path / "out.omex",
            progress=recorder,
        )
        assert recorder.planned == [16]
        assert len(recorder.tasks) == 16


class TestThePlanMatchesTheRun:
    """The promise of the bar: it reaches its end exactly when the run is over."""

    def test_the_run_does_what_it_planned(
        self, ecoli_sbml_path: Path, tmp_path: Path
    ) -> None:
        recorder = Recorder()
        run_frog(
            source_path=ecoli_sbml_path,
            omex_path=tmp_path / "out.omex",
            progress=recorder,
        )
        assert recorder.planned == [8], "the run says up front how much it will do"
        assert (
            len(recorder.tasks) == recorder.planned[0]
        ), "every task that was planned happened, and no task happened that was not planned"

    def test_each_arithmetic_does_the_four_tasks(
        self, ecoli_sbml_path: Path, tmp_path: Path
    ) -> None:
        recorder = Recorder()
        run_frog(
            source_path=ecoli_sbml_path,
            omex_path=tmp_path / "out.omex",
            progress=recorder,
        )
        for curator in CURATOR_KEYS:
            done = [name for name, who in recorder.tasks if who == curator]
            assert done == list(TASK_LABELS), f"{curator} did its four tasks, in order"

    def test_every_task_says_how_many_rows_it_made(
        self, ecoli_sbml_path: Path, tmp_path: Path
    ) -> None:
        recorder = Recorder()
        run_frog(
            source_path=ecoli_sbml_path,
            omex_path=tmp_path / "out.omex",
            progress=recorder,
        )
        assert len(recorder.rows) == len(recorder.tasks)
        counted = dict(recorder.rows)
        # The counts of the report itself: one objective, and a row per reaction or gene.
        assert counted["objective"] == 1
        assert counted["fva"] == 95
        assert counted["reaction_deletions"] == 95
        assert counted["gene_deletions"] == 137


class TestARunThatReportsNothing:
    """A library call and a worker pass no progress, and nothing breaks."""

    def test_a_run_without_a_progress_still_runs(
        self, ecoli_sbml_path: Path, tmp_path: Path
    ) -> None:
        run_frog(source_path=ecoli_sbml_path, omex_path=tmp_path / "out.omex")
        assert (tmp_path / "out.omex").exists()

    def test_the_null_progress_takes_everything_it_is_told(self) -> None:
        progress = NullProgress()
        progress.plan(8)
        with progress.task("fva", "cobrapy") as task:
            task.rows(95)

    def test_nothing_is_drawn_where_it_was_turned_off(self) -> None:
        with console_progress(enabled=False) as progress:
            assert isinstance(progress, NullProgress)

    def test_nothing_is_drawn_where_the_output_is_not_a_terminal(self) -> None:
        # pytest captures the output, so the console is not a terminal here. A spinner written
        # into a log file is a screenful of escape codes nobody can read.
        with console_progress(enabled=True) as progress:
            assert isinstance(progress, NullProgress)


class TestTheLogging:
    """Through rich, on this package's logger, once."""

    def test_the_handler_is_not_added_twice(self) -> None:
        setup_logging(logging.INFO)
        setup_logging(logging.INFO)
        logger = logging.getLogger("fbc_curation")
        assert len(logger.handlers) == 1, "a second call replaces, it does not add"

    def test_the_level_is_what_was_asked_for(self) -> None:
        setup_logging(logging.ERROR)
        assert logging.getLogger("fbc_curation").level == logging.ERROR
        setup_logging(logging.INFO)
        assert logging.getLogger("fbc_curation").level == logging.INFO

    def test_the_logging_of_other_libraries_is_left_alone(self) -> None:
        before = list(logging.getLogger().handlers)
        setup_logging(logging.INFO)
        assert (
            logging.getLogger().handlers == before
        ), "a FROG run has cobrapy and its solvers underneath it, each with opinions of its own"


class TestWhatIsDrawn:
    """The display itself, rendered rather than described."""

    @staticmethod
    def _rows() -> List[str]:
        """One finished task under a half finished run, as rich draws it."""
        screen = Console(file=io.StringIO(), width=100, force_terminal=True)
        progress = Progress(
            SpinnerColumn(finished_text="OK"),
            TextColumn("{task.description}"),
            _OverallBar(bar_width=28),
            TextColumn("{task.fields[rows]}"),
            TimeElapsedColumn(),
            console=screen,
        )
        overall = progress.add_task("FROG", total=2, rows="", overall=True)
        task = progress.add_task(
            "  objective (cobrapy)", total=1, rows="1 row", overall=False
        )
        progress.update(task, completed=1)
        progress.advance(overall)
        drawn = "".join(
            segment.text for segment in screen.render(progress.get_renderable())
        )
        return [line for line in drawn.split("\n") if line.strip()]

    def test_the_run_carries_the_bar(self) -> None:
        run = next(line for line in self._rows() if "FROG" in line)
        assert "\u2501" in run, "the bar counts the tasks that have finished"

    def test_a_task_carries_no_bar(self) -> None:
        """A bar of no width is not no bar: rich reads zero as unset and draws it full.

        This is the mistake the first version of `_OverallBar` made, and it put a full width
        bar on every task row, each of which would have read as a task half done.
        """
        task = next(line for line in self._rows() if "objective" in line)
        assert "\u2501" not in task and "\u257a" not in task
        assert "1 row" in task, "what a task reports is its rows, and the time it took"
