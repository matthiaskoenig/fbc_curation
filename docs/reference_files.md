# FROG files
In the following the four created reference files and the metadata file are described and examples provided for the [`e_coli_core.xml`](https://raw.githubusercontent.com/matthiaskoenig/fbc_curation/develop/src/fbc_curation/resources/examples/models/e_coli_core.xml) model. The files follow the [FROG specification](https://github.com/EBI-BioModels/frog-specification).

All four reference files are tab separated files (TSV). Every file starts with the columns `model` and `objective` and contains a `status` column. The `model` column contains the base name of the model file, e.g. `e_coli_core.xml`. The `objective` column contains the SBML objective id of the objective which was optimized in the respective simulation; all objectives of the SBML-fbc model are reported, not only the active one. The `status` column contains the status of the optimization, either `optimal` (optimization worked) or `infeasible` (no solution found or problem in simulation). A missing numeric value is written as an empty field. The header row is always written, also for a table without entries, e.g. the gene deletions of a model without gene products.

## Metadata file
The metadata file `metadata.json` encodes information about the FROG run and the software and solver which were used. The fields follow the FROG metadata schema [`frog-metadata-v1.json`](https://raw.githubusercontent.com/EBI-BioModels/frog-specification/master/schema/frog-metadata-v1.json).

The following fields are required:

- `frog_version`: version of the FROG specification followed by the report,
- `model_filename`: base name of the model file,
- `model_md5`: MD5 hash of the model file contents,
- `software`: the software components used to create the report; the key `frog` describes the FROG software, the key `solver` the LP solver, further keys describe further software, e.g. `cobrapy`,
- `environment`: description of the execution environment.

The following fields are optional:

- `model_sha256`: SHA256 hash of the model file contents,
- `frog_id`: identifier of the FROG report, unique within a data repository,
- `frog_date`: date of creating the FROG report.

Optional fields are omitted, they are never written as `null`.

A concrete example of the metadata is shown below
```json
{
  "frog_version": "0.0.2",
  "model_filename": "e_coli_core.xml",
  "model_md5": "4574760460afe9e1b3388dc15f354706",
  "model_sha256": "b4db506aeed0e434c1f5f1fdd35feda0dfe5d82badcfda0e9d1342335ab31116",
  "frog_id": "cobrapy_tsv",
  "frog_date": "2026-12-07",
  "software": {
    "frog": {
      "name": "fbc_curation",
      "version": "0.3.2",
      "url": "https://doi.org/10.5281/zenodo.3708271"
    },
    "cobrapy": {
      "name": "cobrapy",
      "version": "0.32.1",
      "url": "https://github.com/opencobra/cobrapy"
    },
    "solver": {
      "name": "glpk",
      "version": "5.0"
    }
  },
  "environment": "posix, Linux, 7.0.0-44-generic"
}
```

## 01 Objective value
The objective value file `01_objective.tsv` contains the four columns `model`, `objective`, `status` and `value`.
The `value` is the optimal value of the respective objective function when the model is optimized. If the status is `infeasible`, the value is empty.
```
model	objective	status	value
e_coli_core.xml	obj	optimal	0.8739215069684295
```
For more information on how to simulate the FBA see [https://cobrapy.readthedocs.io/en/latest/simulating.html](https://cobrapy.readthedocs.io/en/latest/simulating.html).

## 02 Flux variability analysis (FVA)
The FVA file `02_fva.tsv` contains the eight columns `model`, `objective`, `reaction`, `flux`, `status`, `minimum`, `maximum` and `fraction_optimum`. The `reaction` column contains the SBML reaction id. The rows are sorted by reaction id.

Flux variability is calculated with `fraction_optimum = 1.0`, i.e. the objective of the model is set to its maximum in the secondary optimization (percent of optimum is 100%). The `flux` column contains the reference flux of the reaction in an optimal FBA solution, i.e. the flux of this reaction, not the value of the objective. The `minimum` and `maximum` columns contain the minimum and maximum flux of the reaction in the FVA. Both are the result of a separate optimization, so at the level of the solver tolerance `minimum` may exceed `maximum` for a reaction which cannot carry flux.

The `status` is `optimal` if at least one of the two optimizations was solved, and `infeasible` if both failed. The value of a failed optimization is empty. An objective which is `infeasible` in `01_objective.tsv` has no entries in the FVA file.
```
model	objective	reaction	flux	status	minimum	maximum	fraction_optimum
e_coli_core.xml	obj	R_ACALD	0.0	optimal	1.1348525979450152e-14	0.0	1.0
e_coli_core.xml	obj	R_ACALDt	0.0	optimal	3.662182303830574e-15	0.0	1.0
e_coli_core.xml	obj	R_ACKr	1.0297466822596379e-15	optimal	0.0	0.0	1.0
e_coli_core.xml	obj	R_ACONTa	6.007249575350356	optimal	6.007249575350388	6.007249575350355	1.0
e_coli_core.xml	obj	R_ACONTb	6.007249575350356	optimal	6.007249575350388	6.007249575350264	1.0
e_coli_core.xml	obj	R_ACt2r	1.0297466822596379e-15	optimal	1.772023695401875e-14	0.0	1.0
e_coli_core.xml	obj	R_ADK1	0.0	optimal	0.0	-3.4583850794047745e-14	1.0
...
```
For more information: [https://cobrapy.readthedocs.io/en/latest/simulating.html#Running-FVA](https://cobrapy.readthedocs.io/en/latest/simulating.html#Running-FVA)

## 03 Gene deletions
The gene deletion file `03_gene_deletion.tsv` contains the five columns `model`, `objective`, `gene`, `status` and `value`.
The `gene` column contains the SBML gene product ids. The `status` and `value` columns contain the status of the optimization and the optimal objective value under the given gene deletion. A gene is deleted by knocking out every reaction whose gene-protein-reaction association (GPR) becomes false without the gene. If the status is `infeasible` the value is empty. The rows are sorted by gene product id.
```
model	objective	gene	status	value
e_coli_core.xml	obj	G_b0008	optimal	0.873921506968431
e_coli_core.xml	obj	G_b0114	optimal	0.7966959254309566
e_coli_core.xml	obj	G_b0115	optimal	0.7966959254309566
e_coli_core.xml	obj	G_b0116	optimal	0.7823510529477391
...
e_coli_core.xml	obj	G_b2415	infeasible
e_coli_core.xml	obj	G_b2416	infeasible
...
```
For more information: [https://cobrapy.readthedocs.io/en/latest/deletions.html](https://cobrapy.readthedocs.io/en/latest/deletions.html)

## 04 Reaction deletions
The reaction deletion file `04_reaction_deletion.tsv` contains the five columns `model`, `objective`, `reaction`, `status` and `value`.
The `reaction` column contains the SBML reaction ids. The `status` and `value` columns contain the status of the optimization and the optimal objective value under the given reaction deletion, i.e. with the flux bounds of the reaction set to zero. If the status is `infeasible` the value is empty. The rows are sorted by reaction id.
```
model	objective	reaction	status	value
e_coli_core.xml	obj	R_ACALD	optimal	0.8739215069684307
e_coli_core.xml	obj	R_ACALDt	optimal	0.873921506968431
e_coli_core.xml	obj	R_ACKr	optimal	0.873921506968431
e_coli_core.xml	obj	R_ACONTa	optimal	-3.2790312837402413e-15
...
```
For more information: [https://cobrapy.readthedocs.io/en/latest/deletions.html](https://cobrapy.readthedocs.io/en/latest/deletions.html).
