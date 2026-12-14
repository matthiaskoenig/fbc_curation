import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import { type About, load } from "fbc-core";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

// `base` is relative so the build does not depend on the prefix it is served under:
// GitHub Pages serves this at a custom domain's root and at /fbc_curation/ alike.

/**
 * The version of the Python package, which is the version the page ships with.
 *
 * Read from the package's own source rather than repeated in `package.json`, so that
 * bump-my-version moves one number and the footer follows it.
 */
function version(): string {
  const source = readFileSync(
    resolve(import.meta.dirname, "../src/fbc_curation/__init__.py"),
    "utf8",
  );
  const found = /__version__\s*=\s*"([^"]+)"/u.exec(source);
  if (found === null) {
    throw new Error("no __version__ in src/fbc_curation/__init__.py");
  }
  return found[1];
}

/**
 * The commit the footer links: the one the build passes in `VITE_COMMIT`, otherwise the
 * head of the repository. A build with neither leaves it empty and the footer shows the
 * version alone.
 */
function commit(): string {
  const passed = process.env.VITE_COMMIT?.trim();
  if (passed !== undefined && passed !== "") {
    return passed;
  }
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: import.meta.dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

/**
 * What the engine this build bundles says it is: its version, and its solver's.
 *
 * Asked of the installed module rather than read from the range in package.json: a report
 * names the engine and the solver that computed it, and "^0.1.6" is not a version anything
 * ran at. The solver is linked into the module, so the module is the one place to ask.
 */
async function engineAbout(): Promise<About> {
  const engine = resolve(import.meta.dirname, "node_modules/fbc-core");
  const core = await load(readFileSync(resolve(engine, "fbc_core.wasm")));
  return core.about;
}

const about = await engineAbout();

export default defineConfig({
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(version()),
    __APP_COMMIT__: JSON.stringify(commit()),
    __ENGINE_VERSION__: JSON.stringify(about.version),
    __ENGINE_SOLVER__: JSON.stringify(about.solver),
    __ENGINE_SOLVER_VERSION__: JSON.stringify(about.solverVersion),
  },
  plugins: [vue(), tailwindcss()],
});
