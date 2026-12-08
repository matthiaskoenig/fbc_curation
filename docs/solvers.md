# LP solvers

Every number in a FROG report comes out of a linear programme, so which solver produced a
report is part of the report: it is recorded in `metadata.json`.

## cobrapy

The `cobrapy` reports are created with the LP solver configured in cobrapy, by default
GLPK. To use HiGHS instead, install the extra:

```bash
uv tool install "fbc-curation[highs]"
```

or, with pip:

```bash
pip install fbc-curation[highs]
```

and configure it before the FROG analysis:

```python
import cobra

cobra.Configuration().solver = "hybrid"
```

## fbc-core

The `fbc-core` reports are created with [`feasible`](https://crates.io/crates/feasible),
which is built into the engine rather than installed separately, and which is the same
solver whether the report is made on the command line or in a browser.

It offers two arithmetics, and the website lets you pick either or both:

- **Optimization** solves in floating point, which is what every other FROG implementation
  does.
- **Exact** solves in exact rational arithmetic, so the answer carries no rounding error at
  all. It is slower, and it is the one to reach for when two implementations disagree and
  you want to know which is right.

See [choosing the arithmetic](website.md#choosing-the-arithmetic).
