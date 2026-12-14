"""Provide cobrapy fbc curator."""

import logging
from pathlib import Path
from typing import List, Optional

import cobra
import pandas as pd
from cobra import __version__ as cobra_version
from cobra.core import Model
from cobra.exceptions import OptimizationError
from cobra.flux_analysis import (
    flux_variability_analysis,
    single_gene_deletion,
    single_reaction_deletion,
)
from cobra.io import read_sbml_model
from cobra.util import fix_objective_as_constraint

from fbc_curation.curator import Curator
from fbc_curation.frog import (
    Creator,
    CuratorConstants,
    FrogFVA,
    FrogGeneDeletions,
    FrogMetaData,
    FrogObjectives,
    FrogReactionDeletions,
    StatusCode,
    Tool,
)


# use a single core
configuration = cobra.Configuration()
configuration.processes = 1

logger = logging.getLogger(__name__)


class CuratorCobrapy(Curator):
    """FBC curator based on cobrapy."""

    def __init__(
        self,
        model_path: Path,
        frog_id: str,
        curators: List[Creator],
        solver: Optional[str] = None,
    ):
        """Create instance.

        `solver` names the LP solver, either by its own name (`highs`) or by the optlang
        interface which provides it (`hybrid`); `None` is the solver cobrapy is configured
        with. It is set on each model this curator reads, so naming one here reaches no
        other cobrapy model in the process.
        """
        Curator.__init__(
            self, model_path=model_path, frog_id=frog_id, curators=curators
        )
        self.solver_interface: str = Curator.resolve_solver(solver)

    def read_model(self) -> Model:
        """Read the model and solve it with this curator's solver."""
        model = read_sbml_model(str(self.model_path), f_replace={})
        model.solver = self.solver_interface
        self.set_objective(model)
        return model

    def set_metadata(self) -> FrogMetaData:
        """Create metadata dictionary."""

        software = Tool(
            name="cobrapy",
            version=cobra_version,
            url="https://github.com/opencobra/cobrapy",
        )
        solver = self.solver_tool_for(self.solver_interface)
        md = super().metadata(solver=solver, software=software)
        return md

    def objectives(self) -> FrogObjectives:
        """Create pandas DataFrame with objective value.

        see https://cobrapy.readthedocs.io/en/latest/simulating.html
        """
        model = self.read_model()
        try:
            # optimize() does not raise for an infeasible model by default
            solution = model.optimize(raise_error=True)
            df = pd.DataFrame(
                [
                    {
                        "model": self.model_location,
                        "objective": self.objective_id,
                        "status": StatusCode.OPTIMAL,
                        "value": solution.objective_value,
                    }
                ]
            )
        except Exception:
            df = pd.DataFrame(
                [
                    {
                        "model": self.model_location,
                        "objective": self.objective_id,
                        "status": StatusCode.INFEASIBLE,
                        "value": CuratorConstants.VALUE_INFEASIBLE,
                    }
                ]
            )
        return FrogObjectives.from_df(df)

    def fva(self, fraction_of_optimum: float = 1.0) -> FrogFVA:
        """Create DataFrame file with minimum and maximum value of FVA.

        Runs flux variability analysis.
        see https://cobrapy.readthedocs.io/en/latest/simulating.html#Running-FVA
        """
        model = self.read_model()
        solution = model.optimize()
        try:
            df = flux_variability_analysis(
                model,
                model.reactions,
                fraction_of_optimum=fraction_of_optimum,
            )
            df_out = pd.DataFrame(
                {
                    "model": self.model_location,
                    "objective": self.objective_id,
                    "reaction": df.index,
                    # FROG spec "Flux variability report file": reference flux of the
                    # reaction in an optimal FBA solution
                    "flux": solution.fluxes[df.index],
                    "status": StatusCode.OPTIMAL,
                    "minimum": df.minimum,
                    "maximum": df.maximum,
                    "fraction_optimum": fraction_of_optimum,
                }
            )
        except OptimizationError as e:
            logger.error(f"{e}")
            # cobrapy stops at the first failed subproblem. FROG spec "Compound
            # termination status": only failed subproblems are missing and the
            # status is optimal if any subproblem was solved, so solve the
            # subproblems one by one.
            df = pd.DataFrame(
                index=[r.id for r in model.reactions],
                columns=["minimum", "maximum"],
                dtype=float,
            )
            with model:
                fix_objective_as_constraint(model, fraction=fraction_of_optimum)
                for reaction in model.reactions:
                    model.objective = reaction
                    for direction, column in [("min", "minimum"), ("max", "maximum")]:
                        model.objective_direction = direction
                        df.loc[reaction.id, column] = model.slim_optimize(
                            error_value=float("nan")
                        )
            df_out = pd.DataFrame(
                {
                    "model": self.model_location,
                    "objective": self.objective_id,
                    "reaction": df.index,
                    "flux": solution.fluxes[df.index],
                    "status": [
                        StatusCode.INFEASIBLE
                        if pd.isna(lb) and pd.isna(ub)
                        else StatusCode.OPTIMAL
                        for lb, ub in zip(df.minimum, df.maximum)
                    ],
                    "minimum": df.minimum,
                    "maximum": df.maximum,
                    "fraction_optimum": fraction_of_optimum,
                }
            )
        return FrogFVA.from_df(df_out)

    def gene_deletions(self) -> FrogGeneDeletions:
        """Create pd.DataFrame with results of gene deletion.

        https://cobrapy.readthedocs.io/en/latest/deletions.html
        :return: pandas.DataFrame
        """
        model = self.read_model()
        df = single_gene_deletion(model, model.genes)
        df = pd.DataFrame(
            {
                "model": self.model_location,
                "objective": self.objective_id,
                "gene": [set(ids).pop() for ids in df.ids],
                "status": df.status,
                "value": df.growth,
            }
        )
        df.loc[df.status == StatusCode.INFEASIBLE, "value"] = (
            CuratorConstants.VALUE_INFEASIBLE
        )

        if not model.genes:
            logger.error("no genes in model")
            df = pd.DataFrame(
                columns=[
                    "model",
                    "objective",
                    "gene",
                    "status",
                    "value",
                ]
            )

        return FrogGeneDeletions.from_df(df)

    def reaction_deletions(self) -> FrogReactionDeletions:
        """Create pd.DataFrame with results of reaction deletion.

        https://cobrapy.readthedocs.io/en/latest/deletions.html
        :return: pandas.
        """
        model = self.read_model()
        df = single_reaction_deletion(model, model.reactions)

        df = pd.DataFrame(
            {
                "model": self.model_location,
                "objective": self.objective_id,
                "reaction": [set(ids).pop() for ids in df.ids],
                "status": df.status,
                "value": df.growth,
            }
        )
        df.loc[df.status == StatusCode.INFEASIBLE, "value"] = (
            CuratorConstants.VALUE_INFEASIBLE
        )

        return FrogReactionDeletions.from_df(df)
