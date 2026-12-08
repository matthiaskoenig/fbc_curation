# JavaScript

The [`fbc-core`](https://github.com/matthiaskoenig/fbc-core) implementation of FROG is also an
npm package: a WebAssembly module and a small wrapper, which run a FROG analysis in Node or in a
browser with nothing behind them. It is what the [website](website.md) runs. It gives the four
tables of the `fbc-core` report; the comparison against `cobrapy` is what the
[command line tool](cli.md) and [Python](python.md) add on top.

```bash
npm install fbc-core
```

```javascript
import { readFile } from "node:fs/promises";
import { load } from "fbc-core";

const core = await load(import.meta.resolve("fbc-core/fbc_core.wasm"));
const tables = await core.frog(await readFile("e_coli_core.xml", "utf8"));
console.log(tables.objective[0].value, tables.fva.length);
```

The whole example is
[`js/examples/frog.mjs`](https://github.com/matthiaskoenig/fbc-core/blob/develop/js/examples/frog.mjs)
in `fbc-core`, and the [JavaScript page](https://matthiaskoenig.github.io/fbc-core/javascript/)
of its documentation shows the other calls and how to use the module in a page.
