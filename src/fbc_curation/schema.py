"""Schema generation.

Code for creating JSON schema using pydantic.
https://json-schema.org/

Running this module writes the JSON schema of the FROG report and the
documentation page which embeds it.
"""

import json
from pathlib import Path

from pymetadata.console import console

from fbc_curation import FROG_SCHEMA_VERSION_1
from fbc_curation.frog import FrogReport


SCHEMA_URL = (
    "https://raw.githubusercontent.com/matthiaskoenig/fbc_curation/develop/"
    "src/fbc_curation/resources/schema/frog-schema-version-1.json"
)
SCHEMA_DOC_PATH = Path(__file__).parent.parent.parent / "docs" / "schema.md"


def write_schema() -> bytes:
    """Write the JSON schema of the FROG report."""
    schema_dict = FrogReport.model_json_schema()
    json_bytes = json.dumps(schema_dict, indent=2, ensure_ascii=False).encode("utf-8")
    with open(FROG_SCHEMA_VERSION_1, "wb") as f_json:
        f_json.write(json_bytes)
    return json_bytes


def write_schema_docs(json_bytes: bytes) -> None:
    """Write the documentation page which embeds the JSON schema."""
    content = (
        "# JSON Schema\n\n"
        "The JSON schema for FROG version 1 is available from\n"
        f"[frog-schema-version-1.json]({SCHEMA_URL})\n\n"
        "This page is generated with `python -m fbc_curation.schema`.\n\n"
        "```json\n" + json_bytes.decode("utf-8") + "\n```\n"
    )
    SCHEMA_DOC_PATH.write_text(content)


if __name__ == "__main__":
    json_bytes = write_schema()
    console.rule(style="white")
    console.print(f"{FROG_SCHEMA_VERSION_1}")
    write_schema_docs(json_bytes)
    console.print(f"{SCHEMA_DOC_PATH}")
    console.rule(style="white")
