"""Curate fbc with fbc-core.

fbc-core is a Rust implementation of the SBML Level 3 `fbc` package and of the four FROG
algorithms, built on `feasible`, a pure-Rust linear programming solver. It shares no code
with cobrapy and no solver with it, which is the point: a second FROG report is only
evidence if it was produced independently of the first.

It carries no C or C++ code, so the same engine runs natively, in Node and in a browser with
no server behind it.

https://github.com/matthiaskoenig/fbc-core
"""

import logging
from pathlib import Path
from typing import Any, Dict, List

import fbc_core
import pandas as pd

from fbc_curation.curator import Curator
from fbc_curation.frog import (
    Creator,
    FrogFVA,
    FrogGeneDeletions,
    FrogMetaData,
    FrogObjectives,
    FrogReactionDeletions,
    Tool,
)


logger = logging.getLogger(__name__)


class CuratorFbcCore(Curator):
    """FBC curator based on fbc-core.

    Every analysis is one stateless call which takes the SBML document as text and gives back
    plain rows. The engine reads the document itself rather than being handed a model object,
    so nothing of cobrapy's reading or of its solver configuration reaches these numbers.
    """

    def __init__(self, model_path: Path, frog_id: str, curators: List[Creator]):
        """Create instance."""
        Curator.__init__(
            self, model_path=model_path, frog_id=frog_id, curators=curators
        )
        self._model_text: str = model_path.read_text()

    def read_model(self) -> str:
        """Return the SBML document as text, which is what the engine takes."""
        return self._model_text

    def set_metadata(self) -> FrogMetaData:
        """Create metadata dictionary."""
        software = Tool(
            name="fbc-core",
            version=fbc_core.__version__,
            url="https://github.com/matthiaskoenig/fbc-core",
        )
        return super().metadata(software=software, solver=self.solver_tool())

    @staticmethod
    def solver_tool() -> Tool:
        """Describe the LP solver, which is compiled into fbc-core.

        `feasible` is not a package installed beside fbc-core and cannot be swapped for
        another, so its version is not something to look up at run time: fbc-core reports the
        version it was built against.
        """
        return Tool(
            name=fbc_core.SOLVER,
            version=fbc_core.SOLVER_VERSION,
            url="https://crates.io/crates/feasible",
        )

    def _frame(self, rows: List[Dict[str, Any]], **extra: Any) -> pd.DataFrame:
        """A frame of the engine's rows with the columns a FROG table names.

        The engine reports the model by its SBML identifier and names a deleted reaction or
        gene `id`; a FROG table wants the file's base name and the column named after what
        was deleted. Renaming here keeps the engine's contract free of this package's
        spelling.
        """
        df = pd.DataFrame(rows)
        for column, value in extra.items():
            df[column] = value
        df["model"] = self.model_location
        df["objective"] = self.objective_id
        return df

    def objectives(self) -> FrogObjectives:
        """Perform objectives."""
        rows = fbc_core.fba(self._model_text, objective=self.objective_id)
        # the fluxes are the reference solution the other tables are read against, and are
        # not part of the objective table
        df = self._frame([{"status": r["status"], "value": r["value"]} for r in rows])
        return FrogObjectives.from_df(df)

    def fva(self, fraction_of_optimum: float = 1.0) -> FrogFVA:
        """Perform FVA."""
        rows = fbc_core.fva(
            self._model_text,
            objective=self.objective_id,
            fraction_of_optimum=fraction_of_optimum,
        )
        df = self._frame(rows, fraction_optimum=fraction_of_optimum)
        return FrogFVA.from_df(df)

    def gene_deletions(self) -> FrogGeneDeletions:
        """Perform gene deletions."""
        rows = fbc_core.gene_deletion(self._model_text, objective=self.objective_id)
        if not rows:
            logger.error("no genes in model")
            return FrogGeneDeletions.from_df(
                pd.DataFrame(
                    columns=["model", "objective", "gene", "status", "value"]
                )  # ty: ignore[invalid-argument-type]
            )
        df = self._frame(
            [
                {"gene": r["id"], "status": r["status"], "value": r["value"]}
                for r in rows
            ]
        )
        return FrogGeneDeletions.from_df(df)

    def reaction_deletions(self) -> FrogReactionDeletions:
        """Perform reaction deletions."""
        rows = fbc_core.reaction_deletion(self._model_text, objective=self.objective_id)
        df = self._frame(
            [
                {"reaction": r["id"], "status": r["status"], "value": r["value"]}
                for r in rows
            ]
        )
        return FrogReactionDeletions.from_df(df)
