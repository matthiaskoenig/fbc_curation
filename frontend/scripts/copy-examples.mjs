// Copies the repository's own example models into the build, so the page serves them from
// its own origin and `?example=` needs no network beyond the page itself.
//
//   node scripts/copy-examples.mjs            write them
//   node scripts/copy-examples.mjs --check    fail if what is there is stale
//
// Only plain SBML documents. The .omex examples wait for an archive route in the module.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(HERE, "..", "..", "src", "fbc_curation", "resources", "examples", "models");
const TARGET = join(HERE, "..", "public", "examples");

/** The examples, in the order the page lists them: smallest and most familiar first. */
const EXAMPLES = [
  { id: "e_coli_core", name: "E. coli core", filename: "e_coli_core.xml" },
  {
    id: "e_coli_core_no_genes",
    name: "E. coli core, no genes",
    filename: "e_coli_core_no_genes.xml",
  },
  { id: "iJR904", name: "iJR904", filename: "iJR904.xml" },
];

async function read(path) {
  try {
    return await readFile(path);
  } catch {
    return undefined;
  }
}

/**
 * Copies the examples and writes the index the page reads.
 *
 * @param {{check?: boolean}} [options] with `check`, writes nothing and reports what is stale
 * @returns {Promise<string[]>} what is missing or different; empty when everything matches
 */
export async function copyExamples({ check = false } = {}) {
  const stale = [];
  const index = [];

  for (const example of EXAMPLES) {
    const from = join(SOURCE, example.filename);
    const to = join(TARGET, example.filename);
    const wanted = await read(from);
    if (wanted === undefined) {
      stale.push(`${example.filename} is not in ${SOURCE}`);
      continue;
    }
    index.push({ ...example, bytes: wanted.byteLength });

    const found = await read(to);
    if (found === undefined || !found.equals(wanted)) {
      stale.push(example.filename);
      if (!check) {
        await mkdir(TARGET, { recursive: true });
        await writeFile(to, wanted);
      }
    }
  }

  const wantedIndex = `${JSON.stringify(index, undefined, 2)}\n`;
  const indexPath = join(TARGET, "index.json");
  const foundIndex = await read(indexPath);
  if (foundIndex === undefined || foundIndex.toString("utf8") !== wantedIndex) {
    stale.push("index.json");
    if (!check) {
      await mkdir(TARGET, { recursive: true });
      await writeFile(indexPath, wantedIndex);
    }
  }

  return stale;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  const stale = await copyExamples({ check });
  if (check && stale.length > 0) {
    console.error(`the examples in public/ are stale: ${stale.join(", ")}`);
    console.error("run `npm run examples` to refresh them");
    process.exit(1);
  }
  console.log(
    check
      ? "the examples in public/ are current"
      : `wrote ${EXAMPLES.length} examples to ${TARGET}${sep}`,
  );
}
