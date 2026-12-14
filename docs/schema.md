# JSON Schema

The JSON schema for FROG version 1 is available from
[frog-schema-version-1.json](https://raw.githubusercontent.com/matthiaskoenig/fbc_curation/develop/src/fbc_curation/resources/schema/frog-schema-version-1.json)

This page is generated with `python -m fbc_curation.schema`.

```json
{
  "$defs": {
    "FrogFVA": {
      "description": "Definition of FROG FVA.",
      "properties": {
        "fva": {
          "items": {
            "$ref": "#/$defs/FrogFVASingle"
          },
          "title": "Fva",
          "type": "array"
        }
      },
      "required": [
        "fva"
      ],
      "title": "FrogFVA",
      "type": "object"
    },
    "FrogFVASingle": {
      "description": "Frog FVA.",
      "properties": {
        "model": {
          "title": "Model",
          "type": "string"
        },
        "objective": {
          "title": "Objective",
          "type": "string"
        },
        "reaction": {
          "title": "Reaction",
          "type": "string"
        },
        "flux": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ],
          "title": "Flux"
        },
        "status": {
          "$ref": "#/$defs/StatusCode"
        },
        "minimum": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ],
          "title": "Minimum"
        },
        "maximum": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ],
          "title": "Maximum"
        },
        "fraction_optimum": {
          "title": "Fraction Optimum",
          "type": "number"
        }
      },
      "required": [
        "model",
        "objective",
        "reaction",
        "flux",
        "status",
        "minimum",
        "maximum",
        "fraction_optimum"
      ],
      "title": "FrogFVASingle",
      "type": "object"
    },
    "FrogGeneDeletion": {
      "description": "Frog gene deletion.",
      "properties": {
        "model": {
          "title": "Model",
          "type": "string"
        },
        "objective": {
          "title": "Objective",
          "type": "string"
        },
        "gene": {
          "title": "Gene",
          "type": "string"
        },
        "status": {
          "$ref": "#/$defs/StatusCode"
        },
        "value": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ],
          "title": "Value"
        }
      },
      "required": [
        "model",
        "objective",
        "gene",
        "status",
        "value"
      ],
      "title": "FrogGeneDeletion",
      "type": "object"
    },
    "FrogGeneDeletions": {
      "description": "Definition of FROG Gene deletions.",
      "properties": {
        "deletions": {
          "items": {
            "$ref": "#/$defs/FrogGeneDeletion"
          },
          "title": "Deletions",
          "type": "array"
        }
      },
      "required": [
        "deletions"
      ],
      "title": "FrogGeneDeletions",
      "type": "object"
    },
    "FrogMetaData": {
      "description": "FROG metadata.\n\nProperties of `metadata.json` as defined by the FROG specification\n(section \"Metadata file\", schema `frog-metadata-v1.json`).",
      "properties": {
        "frog_version": {
          "default": "0.0.2",
          "description": "Version of the FROG specification followed by the report.",
          "title": "Frog Version",
          "type": "string"
        },
        "model_filename": {
          "description": "Base name of the model file for which the FROG analysis was performed.",
          "title": "Model Filename",
          "type": "string"
        },
        "model_md5": {
          "description": "MD5 hash of model",
          "title": "Model Md5",
          "type": "string"
        },
        "model_sha256": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "description": "SHA256 hash of model",
          "title": "Model Sha256"
        },
        "frog_id": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "description": "Id for the FROG analysis. All frog_ids within an archive must be unique.",
          "title": "Frog Id"
        },
        "frog_date": {
          "anyOf": [
            {
              "format": "date",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "description": "Date of creating the FROG report.",
          "title": "Frog Date"
        },
        "software": {
          "additionalProperties": {
            "$ref": "#/$defs/Tool"
          },
          "description": "Software used to create the report; 'frog' is the software used to run FROG (e.g. 'fbc_curation'), 'solver' the solver used to solve the LP problem (e.g. 'GLPK'), other keys for further software (e.g. 'cobrapy').",
          "title": "Software",
          "type": "object"
        },
        "environment": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "description": "Execution environment such as Linux.",
          "title": "Environment"
        }
      },
      "required": [
        "model_filename",
        "model_md5",
        "software",
        "environment"
      ],
      "title": "FrogMetaData",
      "type": "object"
    },
    "FrogObjective": {
      "description": "Frog Objective.",
      "properties": {
        "model": {
          "title": "Model",
          "type": "string"
        },
        "objective": {
          "title": "Objective",
          "type": "string"
        },
        "status": {
          "$ref": "#/$defs/StatusCode"
        },
        "value": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ],
          "title": "Value"
        }
      },
      "required": [
        "model",
        "objective",
        "status",
        "value"
      ],
      "title": "FrogObjective",
      "type": "object"
    },
    "FrogObjectives": {
      "description": "Definition of FROG Objectives.",
      "properties": {
        "objectives": {
          "items": {
            "$ref": "#/$defs/FrogObjective"
          },
          "title": "Objectives",
          "type": "array"
        }
      },
      "required": [
        "objectives"
      ],
      "title": "FrogObjectives",
      "type": "object"
    },
    "FrogReactionDeletion": {
      "description": "Frog reaction deletion.",
      "properties": {
        "model": {
          "title": "Model",
          "type": "string"
        },
        "objective": {
          "title": "Objective",
          "type": "string"
        },
        "reaction": {
          "title": "Reaction",
          "type": "string"
        },
        "status": {
          "$ref": "#/$defs/StatusCode"
        },
        "value": {
          "anyOf": [
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ],
          "title": "Value"
        }
      },
      "required": [
        "model",
        "objective",
        "reaction",
        "status",
        "value"
      ],
      "title": "FrogReactionDeletion",
      "type": "object"
    },
    "FrogReactionDeletions": {
      "description": "Definition of FROG Reaction deletions.",
      "properties": {
        "deletions": {
          "items": {
            "$ref": "#/$defs/FrogReactionDeletion"
          },
          "title": "Deletions",
          "type": "array"
        }
      },
      "required": [
        "deletions"
      ],
      "title": "FrogReactionDeletions",
      "type": "object"
    },
    "StatusCode": {
      "description": "Status code for simulation results.",
      "enum": [
        "optimal",
        "infeasible"
      ],
      "title": "StatusCode",
      "type": "string"
    },
    "Tool": {
      "description": "Tool description.",
      "properties": {
        "name": {
          "description": "Name of tool/software/library.",
          "title": "Name",
          "type": "string"
        },
        "version": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "description": "Version of tool/software/library.",
          "title": "Version"
        },
        "url": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "description": "URL of tool/software/library.",
          "title": "Url"
        }
      },
      "required": [
        "name",
        "version"
      ],
      "title": "Tool",
      "type": "object"
    }
  },
  "description": "Definition of the FROG standard.",
  "properties": {
    "metadata": {
      "$ref": "#/$defs/FrogMetaData"
    },
    "objectives": {
      "$ref": "#/$defs/FrogObjectives"
    },
    "fva": {
      "$ref": "#/$defs/FrogFVA"
    },
    "reaction_deletions": {
      "$ref": "#/$defs/FrogReactionDeletions"
    },
    "gene_deletions": {
      "$ref": "#/$defs/FrogGeneDeletions"
    }
  },
  "required": [
    "metadata",
    "objectives",
    "fva",
    "reaction_deletions",
    "gene_deletions"
  ],
  "title": "FrogReport",
  "type": "object"
}
```
