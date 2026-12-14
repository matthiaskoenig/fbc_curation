/** Where the page and the package it ships with are developed. */
export const REPOSITORY_URL = "https://github.com/matthiaskoenig/fbc_curation";

/** The lab the work comes out of. */
export const LAB_URL = "https://livermetabolism.com";

/** The concept DOI, which always resolves to the newest release. */
export const DOI_URL = "https://doi.org/10.5281/zenodo.3708271";

/**
 * The documentation, relative to wherever the page is served from.
 *
 * The application sits at the root of the published site and the documentation under
 * `docs/` of the same site, so a relative link follows the site from `github.io` to
 * `runfrog.de` without being changed.
 */
export const DOCS_URL = "./docs/";

/**
 * The command line tool's page, which is where installation lives.
 *
 * A cobrapy report cannot be produced in a page, so the page points at the one place it can
 * be: naming the section rather than the documentation's front door saves a visitor a hunt.
 */
export const CLI_DOCS_URL = "./docs/cli/";

/**
 * The version of the package the page ships with, read from `src/fbc_curation/__init__.py`
 * by the `define` of `vite.config.ts`. One number, moved by bump-my-version.
 */
export const APP_VERSION: string = __APP_VERSION__;

/**
 * The commit the page was built from, injected by the `define` of `vite.config.ts` from
 * `VITE_COMMIT` or from the head of the repository. Empty when the build knows neither,
 * for example in a container holding the sources without the repository.
 */
export const APP_COMMIT: string = __APP_COMMIT__;

/** The engine version this build bundles, which is what a report it writes was computed by. */
export const ENGINE_VERSION: string = __ENGINE_VERSION__;

/**
 * The linear programming solver compiled into that engine, and its version, as the engine
 * itself states them. A FROG report names the solver its numbers came from.
 */
export const ENGINE_SOLVER: string = __ENGINE_SOLVER__;
export const ENGINE_SOLVER_VERSION: string = __ENGINE_SOLVER_VERSION__;

/** The repository page for a commit. */
export const COMMIT_URL = (commit: string): string => `${REPOSITORY_URL}/commit/${commit}`;

/** The engine the page computes with, and where its open work is tracked. */
export const ENGINE_URL = "https://github.com/matthiaskoenig/fbc-core";

/**
 * The issue a downloadable FROG archive waits on.
 *
 * A FROG archive is more than the four tables: it carries the report's metadata, the
 * format's own column names, and a COMBINE manifest around them. Writing a second,
 * divergent copy of that in a page is exactly what the design rules out, so it is built
 * once in the engine that produced the numbers and used from Rust, Python and here.
 */
export const ARCHIVE_ISSUE_URL = `${ENGINE_URL}/issues/9`;

/**
 * The issue the authoritative report comparison waits on.
 *
 * The page compares two tables it computed itself, at the tolerances the FROG
 * specification names. A verdict over whole reports - every table, the metadata, the
 * severities, what the outcome is called - is the format's, and is built once in the
 * engine rather than a second time here.
 */
export const COMPARISON_ISSUE_URL = `${ENGINE_URL}/issues/6`;

/** The repository page for a release tag. */
export const RELEASE_URL = (version: string): string => `${REPOSITORY_URL}/releases/tag/${version}`;
