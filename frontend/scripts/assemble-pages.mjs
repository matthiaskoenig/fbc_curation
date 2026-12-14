// Assembles one directory for GitHub Pages: the application at the root, the Zensical
// documentation under docs/. Plain node, no dependency, so CI needs nothing installed to
// run it and so it can be tested without a build.
//
//   node scripts/assemble-pages.mjs --app frontend/dist --docs site --out pages [--domain runfrog.de]

import { access, cp, mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

/** Every file in a directory tree, as paths relative to it. */
async function filesUnder(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)));
}

/** Fails with the path in the message when a directory is not there to be copied. */
async function requireDirectory(path, what) {
  let found;
  try {
    found = await stat(path);
  } catch {
    throw new Error(`the ${what} directory ${path} does not exist: nothing was assembled`);
  }
  if (!found.isDirectory()) {
    throw new Error(`the ${what} path ${path} is not a directory: nothing was assembled`);
  }
}

/**
 * Builds the published directory.
 *
 * The collision check runs before anything is written, so a refusal leaves no half
 * assembled directory behind rather than a tree that looks plausible and is wrong.
 *
 * @param {{app: string, docs: string, out: string, domain?: string}} where
 */
export async function assemble({ app, docs, out, domain }) {
  // Everything that can refuse has to refuse before the output is removed. A documentation
  // build that failed earlier would otherwise leave a published directory holding the
  // application and no documentation, which looks like a successful deploy.
  await requireDirectory(app, "application");
  await requireDirectory(docs, "documentation");
  try {
    await access(join(app, "index.html"));
  } catch {
    throw new Error(`${join(app, "index.html")} is missing: the application was not built`);
  }

  const colliding = (await filesUnder(app)).filter(
    (path) => path === "docs" || path.startsWith(`docs${sep}`),
  );
  if (colliding.length > 0) {
    throw new Error(
      `the application has ${colliding.length} file(s) under docs/, where the documentation ` +
        `goes, so publishing would hide one of them: ${colliding.join(", ")}`,
    );
  }

  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(app, out, { recursive: true });
  await cp(docs, join(out, "docs"), { recursive: true });

  // Without this, Pages runs Jekyll, which drops files and directories whose names begin
  // with an underscore. Vite does not emit any today; a dependency could.
  await writeFile(join(out, ".nojekyll"), "");

  if (domain !== undefined) {
    await writeFile(join(out, "CNAME"), `${domain}\n`);
  }
}

function argument(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
}

// Only when run as a command, not when a test imports it.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = argument("app");
  const docs = argument("docs");
  const out = argument("out");
  if (app === undefined || docs === undefined || out === undefined) {
    console.error("usage: assemble-pages.mjs --app DIR --docs DIR --out DIR [--domain NAME]");
    process.exit(2);
  }
  await assemble({ app, docs, out, domain: argument("domain") });
  console.log(`assembled ${out}: ${app} at the root, ${docs} under docs/`);
}
