"""Command line tool `runfrog` for creating FROG reports."""

import logging
from pathlib import Path

from pymetadata.console import console
from rich.panel import Panel

from fbc_curation import __citation__, __version__
from fbc_curation.console import console_progress, setup_logging
from fbc_curation.compare import FrogComparison
from fbc_curation.curator import Curator
from fbc_curation.worker import run_frog


logger = logging.getLogger(__name__)


def main() -> None:
    """Entry point which runs FROG report script.

    The script is registered as `runfrog` command.

    Example:
        runfrog --input resources/examples/models/e_coli_core.xml
          --output resources/examples/results/e_coli_core.omex
        python runfrog.py --input resources/examples/models/e_coli_core.xml
          --path resources/examples/results/e_coli_core.omex

    """

    import optparse
    import sys

    parser = optparse.OptionParser()
    parser.add_option(
        "-i",
        "--input",
        action="store",
        dest="input_path",
        help="(required) path to COMBINE archive (OMEX) with SBML model or "
        "an SBML model",
    )
    parser.add_option(
        "-o",
        "--output",
        action="store",
        dest="output_path",
        help="(required) omex output path to write FROG",
    )
    parser.add_option(
        "-s",
        "--solver",
        action="store",
        dest="solver",
        help="(optional) LP solver the cobrapy report is produced over, named either by "
        "itself ('highs') or by the optlang interface which provides it ('hybrid'). "
        "Default: 'glpk', which every installation has. The fbc-core report always uses "
        "its own solver.",
    )
    parser.add_option(
        "-v",
        "--verbose",
        action="store_true",
        dest="verbose",
        default=False,
        help="(optional) say what each task is doing while it runs. Warnings and errors are "
        "printed either way.",
    )
    parser.add_option(
        "-q",
        "--quiet",
        action="store_true",
        dest="quiet",
        default=False,
        help="(optional) no banner and no progress, and errors only in the log. The outcome "
        "of the comparison is still printed: it is the answer, not decoration.",
    )
    parser.add_option(
        "--no-progress",
        action="store_true",
        dest="no_progress",
        default=False,
        help="(optional) do not draw the progress of the run. Progress is drawn only on a "
        "terminal in any case.",
    )
    # parser.add_option(
    #     "-r",
    #     "--reference",
    #     action="store",
    #     dest="reference_path",
    #     help="(optional) path to COMBINE archive (OMEX) with FROG results "
    #     "to include in comparison",
    # )

    options, args = parser.parse_args()

    # The logging is set up before anything is printed, so that a warning raised while the
    # model is read goes through the same handler as the rest.
    setup_logging(
        logging.ERROR
        if options.quiet
        else (logging.INFO if options.verbose else logging.WARNING)
    )

    if not options.quiet:
        console.print(
            Panel(
                f":frog: [bold]FBC CURATION FROG ANALYSIS[/bold] :frog:\n"
                f"[dim]version[/dim] {__version__}  "
                f"[dim]https://github.com/matthiaskoenig/fbc_curation[/dim]\n"
                f"[dim]citation[/dim] {__citation__}",
                border_style="green",
                padding=(0, 2),
                expand=False,
            )
        )

    def _parser_message(text: str) -> None:
        console.print(text)
        parser.print_help()
        console.rule(style="white")
        sys.exit(1)

    if not options.input_path:
        _parser_message("Required argument '--input' missing")
    if not options.output_path:
        _parser_message("Required argument '--output' missing")

    input_path = Path(options.input_path)
    if not input_path.exists():
        _parser_message(
            f"--input '{options.input_path}' does not exist, ensure valid model or "
            f"OMEX path."
        )

    output_path = Path(options.output_path)
    if not str(output_path).endswith(".omex"):
        _parser_message(
            f"--output '{options.input_path}' output path must end in '.omex'"
        )

    # reference_path: Optional[Path] = None
    # if options.reference_path:
    #     reference_path = Path(options.reference_path)
    #     if not reference_path.exists():
    #         _parser_message(
    #             f"--reference '{options.reference_path}' does not exist, ensure "
    #             f"valid reference path."
    #         )

    # Refused here, before the model is read, rather than at the first solve.
    if options.solver is not None:
        try:
            Curator.resolve_solver(options.solver)
        except ValueError as err:
            _parser_message(str(err))

    with console_progress(
        enabled=not options.no_progress and not options.quiet
    ) as progress:
        run_frog(
            source_path=input_path,
            omex_path=output_path,
            solver=options.solver,
            progress=progress,
        )

    model_reports = FrogComparison.read_reports_from_omex(omex_path=output_path)
    for _, reports in model_reports.items():
        FrogComparison.compare_reports(reports=reports)


if __name__ == "__main__":
    main()
