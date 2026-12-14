"""How `runfrog` talks to a terminal: the logging, and the progress of a run.

The web frontend shows one row per task with a spinner that becomes a check, the number of rows
the task produced, and how long it took. This is the same thing on a terminal, deliberately:
somebody who has used the one should recognise the other.

No task has a percentage, which is the same call the frontend made and for the same reason. A
FROG task is finished or it is not; nothing inside it reports how far through it is, so a bar
filling up across one task would be an invention, and a number a program puts on the screen is
read as a fact.

The one bar here counts something that is actually counted: how many of the planned tasks have
finished. That is known exactly, from the objectives of the model and the two arithmetics every
run does, before the first one starts.
"""

from __future__ import annotations

import logging
from contextlib import AbstractContextManager, contextmanager
from types import TracebackType
from typing import Any, Generator, Optional, Protocol

from pymetadata.console import console
from rich.console import RenderableType
from rich.logging import RichHandler
from rich.progress import (
    BarColumn,
    Progress,
    ProgressColumn,
    SpinnerColumn,
    Task,
    TaskID,
    TextColumn,
    TimeElapsedColumn,
)
from rich.text import Text


__all__ = [
    "TASK_LABELS",
    "RunProgress",
    "console_progress",
    "setup_logging",
]


#: What each task is called on the screen. The keys are the module's, the values the reader's,
#: and they are the words the frontend uses so that the two read alike.
TASK_LABELS = {
    "objective": "objective",
    "fva": "flux variability",
    "reaction_deletions": "reaction deletion",
    "gene_deletions": "gene deletion",
}


def setup_logging(level: int = logging.WARNING) -> None:
    """Send the logging of this program through rich, on the console it already shares.

    Only the handler of this package is replaced. A library which configures the root logger
    takes the output of every other library with it, and a FROG run has cobrapy, optlang and
    their solvers underneath it, each with opinions of its own.
    """
    logger = logging.getLogger("fbc_curation")
    logger.setLevel(level)
    # Replacing rather than adding: `runfrog` may be called twice in one process, and a second
    # handler would print everything twice.
    for handler in list(logger.handlers):
        logger.removeHandler(handler)
    handler = RichHandler(
        console=console,
        show_time=False,
        show_path=False,
        rich_tracebacks=True,
        markup=False,
    )
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
    # The messages of this package are its own; nothing above it has to print them again.
    logger.propagate = False


class _OverallBar(ProgressColumn):
    """The bar of the whole run, and nothing on the rows of the single tasks.

    rich draws every column on every row. A task of its own has nothing to fill a bar with, so
    this one draws for the run and leaves the task rows with the spinner that is the truth
    about them: running, or finished.

    It holds a `BarColumn` rather than inheriting from one. A subclass would have to return a
    bar from every row, and a bar of no width is not no bar: rich reads a width of zero as
    "unset" and draws it the full width of the column.
    """

    def __init__(self, **bar: Any) -> None:
        super().__init__()
        self._bar = BarColumn(**bar)

    def render(self, task: "Task") -> RenderableType:
        if not task.fields.get("overall", False):
            return Text("")
        return self._bar.render(task)


class TaskHandle(Protocol):
    """What a task reports while it runs."""

    def rows(self, count: int) -> None:
        """Say how many rows this task produced, which is known only once it is done."""


class _Task:
    def __init__(self, progress: Progress, task_id: TaskID) -> None:
        self._progress = progress
        self._task_id = task_id
        self._rows: Optional[int] = None

    def rows(self, count: int) -> None:
        self._rows = count
        self._progress.update(self._task_id, rows=_rows(count))

    def done(self) -> None:
        self._progress.update(self._task_id, completed=1, rows=_rows(self._rows))


class _NullTask:
    def rows(self, count: int) -> None:
        return None


def _rows(count: Optional[int]) -> str:
    """ "1 row", "95 rows". A count a program gets wrong reads as a count it did not check."""
    if count is None:
        return ""
    return f"{count} row{'' if count == 1 else 's'}"


class RunProgress(Protocol):
    """What a run reports while it happens."""

    def plan(self, tasks: int) -> None:
        """How many tasks this run will do, for the bar of the whole run."""

    def task(self, name: str, curator: str) -> AbstractContextManager[TaskHandle]:
        """One task of one curator, from the moment it starts to the moment it is finished."""


class NullProgress:
    """A run which reports nothing, which is what a library call and a worker want."""

    def plan(self, tasks: int) -> None:
        return None

    @contextmanager
    def task(self, name: str, curator: str) -> Generator[TaskHandle, None, None]:
        yield _NullTask()


class _ConsoleProgress:
    """A run which reports to a terminal, one row per task under a bar of the whole run."""

    def __init__(self, progress: Progress, overall: TaskID) -> None:
        self._progress = progress
        self._overall = overall

    def plan(self, tasks: int) -> None:
        """How many tasks this run will do, which is known before the first one starts."""
        self._progress.update(self._overall, total=tasks)

    @contextmanager
    def task(self, name: str, curator: str) -> Generator[TaskHandle, None, None]:
        label = TASK_LABELS.get(name, name)
        task_id = self._progress.add_task(
            f"  {label} [dim]({curator})[/dim]",
            total=1,
            rows="",
            overall=False,
            start=True,
        )
        handle = _Task(self._progress, task_id)
        try:
            yield handle
        finally:
            handle.done()
            self._progress.advance(self._overall)


class _Session:
    """The progress display for the length of one run."""

    def __init__(self, progress: Optional[Progress]) -> None:
        self._progress = progress

    def __enter__(self) -> RunProgress:
        if self._progress is None:
            return NullProgress()
        self._progress.__enter__()
        # The bar of the whole run, which is told its total once the model has been read.
        overall = self._progress.add_task("FROG", total=None, rows="", overall=True)
        return _ConsoleProgress(self._progress, overall)

    def __exit__(
        self,
        kind: Optional[type[BaseException]],
        value: Optional[BaseException],
        traceback: Optional[TracebackType],
    ) -> None:
        if self._progress is not None:
            self._progress.__exit__(kind, value, traceback)


def console_progress(enabled: bool = True) -> _Session:
    """The progress of a run, on the console this program already shares.

    Off where it is not wanted, and off where the output is not a terminal: a spinner written
    into a log file or a CI transcript is a screenful of escape codes nobody can read, and the
    log lines of each task say the same thing in one line each.
    """
    if not enabled or not console.is_terminal:
        return _Session(None)
    return _Session(
        Progress(
            SpinnerColumn(finished_text="[green]OK[/green]"),
            TextColumn("{task.description}"),
            # Only the bar of the whole run is drawn: it counts finished tasks, which is a
            # thing that is counted. A task of its own has nothing to fill a bar with.
            _OverallBar(
                bar_width=28,
                style="grey30",
                complete_style="green",
                finished_style="green",
            ),
            TextColumn("{task.fields[rows]}", style="cyan"),
            TimeElapsedColumn(),
            console=console,
            transient=False,
        )
    )
