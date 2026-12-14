"""Base class for all FBC curators."""

import importlib.metadata
import logging
import os
import platform
from collections import defaultdict, namedtuple
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cobra
import libsbml
from cobra.io import read_sbml_model
from cobra.util.solver import interface_to_str, solvers
from fbc_curation.console import NullProgress, RunProgress

from fbc_curation import __citation__, __software__, __version__
from fbc_curation.frog import (
    Creator,
    FrogFVA,
    FrogGeneDeletions,
    FrogMetaData,
    FrogObjectives,
    FrogReactionDeletions,
    FrogReport,
    StatusCode,
    Tool,
)


ObjectiveInformation = namedtuple(
    "ObjectiveInformation", "active_objective objective_ids flux_objectives"
)

# objective direction and reaction coefficients: {objective_id: (direction, {rid: c})}
FluxObjectives = Dict[str, Tuple[str, Dict[str, float]]]

# the solver behind an optlang interface, and the Python package its version comes from,
# where the two are not the same word
SOLVER_PACKAGES: Dict[str, Tuple[str, str]] = {
    "hybrid": ("highs", "highspy"),
    "gurobi": ("gurobi", "gurobipy"),
}

# the solver names a caller may ask for, mapped to the optlang interface which provides them.
# optlang calls its HiGHS interface `hybrid` because it crosses over to OSQP for quadratic
# problems, and nothing FROG asks is quadratic, so `highs` is the honest name for it here.
SOLVER_ALIASES: Dict[str, str] = {"highs": "hybrid"}

logger = logging.getLogger(__name__)


class Curator:
    """Base class of all Curator implementations."""

    def __init__(self, model_path: Path, frog_id: str, curators: List[Creator]):
        """Create instance."""
        if not model_path.exists():
            raise ValueError(f"model_path does not exist: '{model_path}'")

        self.frog_id: str = frog_id
        self.curators = curators
        self.model_path: Path = model_path
        # FROG spec: the `model` column is the base name of the model file
        self.model_location: str = self.model_path.name
        active_objective, objective_ids, flux_objectives = (
            Curator._read_objective_information(model_path)
        )
        self.objective_id = active_objective
        self.objective_ids = objective_ids
        self.flux_objectives = flux_objectives

    def __str__(self) -> str:
        """Create string representation."""
        lines = [
            f"--- {self.__class__.__name__} ---",
            f"\tmodel_path: {self.model_path}",
            f"\tobjective_id: {self.objective_id}",
        ]
        return "\n".join(lines)

    def read_model(self) -> Any:
        """Read the model, in whatever form this curator's engine takes.

        cobrapy is handed a `cobra.Model`; fbc-core is handed the SBML document as text and
        reads it itself. What comes back is therefore the engine's business, not this class's.
        """
        raise NotImplementedError

    def set_objective(self, model: cobra.Model) -> None:
        """Set the SBML objective `self.objective_id` on the cobra model.

        cobrapy only reads the active objective from SBML-fbc.
        """
        if self.objective_id not in self.flux_objectives:
            return
        direction, coefficients = self.flux_objectives[self.objective_id]
        model.objective = {
            model.reactions.get_by_id(rid): coefficient
            for rid, coefficient in coefficients.items()
        }
        model.objective_direction = direction

    @staticmethod
    def default_solver() -> str:
        """The solver a report is produced over when none is named.

        Not cobrapy's configured solver, which is whichever optlang backend happens to be
        installed: a report produced over one is not the report another installation
        produces, and a FROG report exists to be reproduced (issue #63). glpk is the one
        solver every installation has, because cobrapy depends on swiglpk itself.
        """
        return "glpk"

    @staticmethod
    def resolve_solver(solver: Optional[str]) -> str:
        """Resolve a solver name to the optlang interface cobrapy knows it by.

        `None` is `default_solver()`, not the ambient configuration. An unknown name is
        refused here, where the curator is created, rather than at the first solve.
        """
        if solver is None:
            return Curator.default_solver()
        interface = SOLVER_ALIASES.get(solver, solver)
        if interface not in solvers:
            available = ", ".join(sorted(set(solvers) | set(SOLVER_ALIASES)))
            raise ValueError(
                f"No solver '{solver}' in this environment, so a FROG report cannot be "
                f"produced over it. Available: {available}."
            )
        return interface

    @staticmethod
    def solver_tool() -> Tool:
        """Describe the LP solver cobrapy is configured with."""
        return Curator.solver_tool_for(interface_to_str(cobra.Configuration().solver))

    @staticmethod
    def solver_tool_for(interface: str) -> Tool:
        """Describe the LP solver behind an optlang interface name.

        FROG spec "Metadata file": `software.solver` describes the solver which
        was used, not always GLPK.
        """
        if interface.startswith("glpk"):
            from swiglpk import GLP_MAJOR_VERSION, GLP_MINOR_VERSION

            # glpk and glpk_exact are different solvers and give different numbers, so a
            # report that called both of them "glpk" would mislead about its own origin.
            return Tool(
                name="glpk-exact" if interface == "glpk_exact" else "glpk",
                version=f"{GLP_MAJOR_VERSION}.{GLP_MINOR_VERSION}",
                url=None,
            )
        name, package = SOLVER_PACKAGES.get(interface, (interface, interface))
        try:
            version: Optional[str] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            logger.warning(f"No version for solver package '{package}'")
            version = None
        return Tool(name=name, version=version, url=None)

    def metadata(self, software: Tool, solver: Tool) -> FrogMetaData:
        """Create metadata."""
        md = FrogMetaData(
            model_filename=self.model_location,
            model_md5=FrogMetaData.md5_for_path(self.model_path),
            model_sha256=FrogMetaData.sha256_for_path(self.model_path),
            frog_id=self.frog_id,
            frog_date=date.today(),
            # FROG spec "Metadata file": `software.frog` and `software.solver`
            # are required, further software is listed under its own key
            software={
                "frog": Tool(
                    name=__software__,
                    version=__version__,
                    url=__citation__,
                ),
                software.name: software,
                "solver": solver,
            },
            environment=f"{os.name}, {platform.system()}, {platform.release()}",
        )

        return md

    def set_metadata(self) -> FrogMetaData:
        """Create metadata for given curator."""
        raise NotImplementedError

    def objectives(self) -> FrogObjectives:
        """Perform objectives."""
        raise NotImplementedError

    def fva(self) -> FrogFVA:
        """Perform FVA."""
        raise NotImplementedError

    def gene_deletions(self) -> FrogGeneDeletions:
        """Perform gene deletions."""
        raise NotImplementedError

    def reaction_deletions(self) -> FrogReactionDeletions:
        """Perform reaction deletions."""
        raise NotImplementedError

    def run(self, progress: Optional[RunProgress] = None) -> FrogReport:
        """Run the curator and return the FROG report.

        `progress` is told as each of the four tasks starts and finishes, which is what the
        command line draws. A caller which wants nothing drawn passes nothing, and a worker
        serving the web frontend reports through that instead.
        """

        report = progress if progress is not None else NullProgress()
        # `frog_id` is what the report calls this arithmetic, 'cobrapy' or 'fbc-core'. The
        # screen says the same word the FROG files do, not the name of the class.
        name = self.frog_id
        logger.info("* metadata")
        metadata = self.set_metadata()

        objectives = FrogObjectives(objectives=[])
        fva = FrogFVA(fva=[])
        reaction_deletions = FrogReactionDeletions(deletions=[])
        gene_deletions = FrogGeneDeletions(deletions=[])
        # FROG spec: entries for each objective described by the model file.
        # `self.objective_id` selects the objective of the next analysis, the
        # active objective of the model is restored afterwards.
        active_objective = self.objective_id
        try:
            for objective_id in self.objective_ids:
                self.objective_id = objective_id
                logger.info(f"* objectives '{objective_id}'")
                with report.task("objective", name) as task:
                    objective = self.objectives()
                    objectives.objectives.extend(objective.objectives)
                    task.rows(len(objective.objectives))

                logger.info("* fva")
                # FROG spec "Flux variability report file": no FVA entries for an
                # objective which is infeasible in the objective report
                with report.task("fva", name) as task:
                    if all(
                        o.status == StatusCode.OPTIMAL for o in objective.objectives
                    ):
                        rows = self.fva().fva
                        fva.fva.extend(rows)
                        task.rows(len(rows))
                    else:
                        task.rows(0)

                logger.info("* reactiondeletions")
                with report.task("reaction_deletions", name) as task:
                    rows_r = self.reaction_deletions().deletions
                    reaction_deletions.deletions.extend(rows_r)
                    task.rows(len(rows_r))

                logger.info("* genedeletions")
                with report.task("gene_deletions", name) as task:
                    rows_g = self.gene_deletions().deletions
                    gene_deletions.deletions.extend(rows_g)
                    task.rows(len(rows_g))
        finally:
            self.objective_id = active_objective

        return FrogReport(
            metadata=metadata,
            objectives=objectives,
            fva=fva,
            gene_deletions=gene_deletions,
            reaction_deletions=reaction_deletions,
        )

    @staticmethod
    def _knockout_reactions_for_genes(
        model_path: Path, genes: Optional[List[cobra.core.Gene]] = None
    ) -> Dict[str, List[str]]:
        """Calculate mapping of genes to affected reactions.

        Which reactions are knocked out by a given gene.
        A single gene knockout can affect multiple reactions.
        Uses GPR mappings.
        """
        model: cobra.core.Model = read_sbml_model(str(model_path), f_replace={})
        if genes is None:
            genes = model.genes

        knockout_reactions = defaultdict(list)
        for reaction in model.reactions:  # type: cobra.core.Reaction
            gpr: str = reaction.gene_reaction_rule
            tree = cobra.core.gene.GPR().from_string(gpr)
            gpr_genes = tree.genes
            gene: cobra.core.Gene
            for gene in genes:
                if gene.id not in gpr_genes:
                    gene_essential = False
                else:
                    # eval_gpr: True if the gene reaction rule is true with
                    # the given knockouts otherwise false; evaluate the GPR of
                    # this reaction (`tree`), an empty GPR() is always true
                    gene_essential = not tree.eval(knockouts={gene.id})

                if gene_essential:
                    knockout_reactions[gene.id].append(reaction.id)

        return knockout_reactions

    @staticmethod
    def _read_objective_information(model_path: Path) -> ObjectiveInformation:
        """Read objective information from SBML file structure."""
        # read objective information from sbml (multiple objectives)
        doc: libsbml.SBMLDocument = libsbml.readSBMLFromFile(str(model_path))
        model: libsbml.Model = doc.getModel()
        if model is None:
            raise ValueError(f"No SBML model found in '{model_path}'")
        fbc_model: libsbml.FbcModelPlugin = model.getPlugin("fbc")
        if fbc_model is None:
            # model is an old SBML model without fbc information (use cobra default)
            # problems with the automatic up-conversions
            active_objective = "obj"
            objective_ids = ["obj"]
            flux_objectives: FluxObjectives = {}
        else:
            active = fbc_model.getActiveObjective()
            if active is None:
                raise ValueError(f"No active FBC objective found in '{model_path}'")
            active_objective = active.getId()
            objective_ids = []
            flux_objectives = {}
            objective: libsbml.Objective
            for objective in fbc_model.getListOfObjectives():
                objective_ids.append(objective.getId())
                flux_objectives[objective.getId()] = (
                    "min" if objective.getType() == "minimize" else "max",
                    {
                        flux_objective.getReaction(): flux_objective.getCoefficient()
                        for flux_objective in objective.getListOfFluxObjectives()
                    },
                )

        return ObjectiveInformation(
            active_objective=active_objective,
            objective_ids=objective_ids,
            flux_objectives=flux_objectives,
        )
