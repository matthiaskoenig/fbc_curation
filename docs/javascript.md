# JavaScript

The [`fbc-core`](https://github.com/matthiaskoenig/fbc-core) implementation of FROG is also an
npm package: a WebAssembly module and a small wrapper, which run a FROG analysis in Node or in a
browser with nothing behind them. It is what the [website](website.md) runs. It gives the
`fbc-core` report - the four tables, and the record of what produced them as a COMBINE archive;
the comparison against `cobrapy` is what the [command line tool](cli.md) and
[Python](python.md) add on top.

```bash
npm install fbc-core
```

```javascript
import { readFile, writeFile } from "node:fs/promises";
import { load } from "fbc-core";

const core = await load(import.meta.resolve("fbc-core/fbc_core.wasm"));
const modelText = await readFile("e_coli_core.xml", "utf8");

// the four tables of a FROG report
const tables = await core.frog(modelText);
console.log(tables.objective[0].value, tables.fva.length);

// the whole report, beside the model, as a COMBINE archive
const archive = await core.archive(modelText, tables, { filename: "e_coli_core.xml" });
await writeFile("e_coli_core.omex", archive);
```

The report's `metadata.json` names `fbc-core` and its solver with their versions, which
`core.about` gives as `version`, `solver` and `solverVersion`.

The whole example is
[`js/examples/frog.mjs`](https://github.com/matthiaskoenig/fbc-core/blob/develop/js/examples/frog.mjs)
in `fbc-core`, and the [JavaScript page](https://matthiaskoenig.github.io/fbc-core/javascript/)
of its documentation shows the other calls and how to use the module in a page.
