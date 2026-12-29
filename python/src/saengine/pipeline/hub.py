"""The engine of SAEngine Hub: the two commands the launcher runs.

    python -I -m saengine.pipeline.hub status <project folder> --json
    python -I -m saengine.pipeline.hub new-building <spec.json> <parent folder> --json

Stdout holds one JSON document and nothing else, the same as ``saengine <command> --json`` gives
(:mod:`saengine.cli.main`): ``status`` has ``parts`` and ``next``, ``new-building`` has
``newBuilding`` (``root``, ``notes``, ...). On a failure the document has ``error``, the same message
is the last line of stderr, and the exit code is not 0. ``--json`` is accepted because the Hub sends
it; the answer is always JSON.

``status`` only reads the project. This module exists beside the command line because that one loads
the editing actions of every program before it looks at the command: the Hub has only the shared
packages and this one. So nothing here may import another program, and each command imports what it
needs itself.
"""

from __future__ import annotations

import contextlib
import json
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import saengine

#: As ``saengine.cli.main``: the Hub also reads the answers of an installed SAEngine.
JSON_SCHEMA = "saengine.cli/1"
EXIT_OK, EXIT_USAGE, EXIT_ERROR = 0, 2, 3

USAGE = "usage: saengine.pipeline.hub status <project> | new-building <spec.json> <folder> [--json]"


class HubError(Exception):
    """A failure the engineer can act on, in the words the Hub shows."""

    def __init__(self, message: str, code: int = EXIT_ERROR) -> None:
        super().__init__(message)
        self.code = code


def status(root: str) -> dict[str, Any]:
    """The state of each part of the project in ``root`` and the part to work on next."""
    from saengine.pipeline.status import next_step, part_statuses
    from saengine.project.folder import ProjectError, open_project

    try:
        project = open_project(root)
    except ProjectError as error:
        raise HubError(str(error), EXIT_USAGE) from error
    statuses = part_statuses(project)
    found = next_step(statuses)
    return {
        "project": {"root": str(project.root), "name": project.name, "type": project.type},
        "parts": [s.to_json() for s in statuses],
        "next": found[1].part if found else None,
    }


def new_building(spec_file: str, folder: str) -> dict[str, Any]:
    """Generates the building of ``spec_file`` into a new project in ``folder`` (made if missing)."""
    from saengine.project.new_building import NewBuildingError, create_building

    path = Path(spec_file)
    if not path.is_file():
        raise HubError(f"{spec_file} does not exist", EXIT_USAGE)
    try:
        spec = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise HubError(f"{spec_file} is not a JSON file: {error}", EXIT_USAGE) from error
    if not isinstance(spec, dict):
        raise HubError(f"{spec_file}: the spec must be a JSON object", EXIT_USAGE)
    parent = Path(folder).expanduser().resolve()
    try:
        parent.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        raise HubError(f"the folder {folder} could not be created: {error}") from error
    try:
        return {"newBuilding": create_building(spec, parent)}
    except NewBuildingError as error:
        raise HubError(str(error)) from error


#: Command -> (what runs it, how many arguments it takes).
COMMANDS = {"status": (status, 1), "new-building": (new_building, 2)}


def main(argv: Sequence[str] | None = None) -> int:
    """Runs one command; returns the exit code."""
    # A file name Windows allows but UTF-8 does not becomes "\udc00", which JSON reads back.
    for stream in (sys.stdout, sys.stderr):
        with contextlib.suppress(AttributeError, ValueError):
            stream.reconfigure(encoding="utf-8", errors="backslashreplace")  # type: ignore[union-attr]
    words = [w for w in (sys.argv[1:] if argv is None else argv) if w != "--json"]
    command, args = (words[0], words[1:]) if words else ("", [])
    code = EXIT_OK
    # What a library prints goes to stderr: stdout is the document.
    with contextlib.redirect_stdout(sys.stderr):
        try:
            run, count = COMMANDS.get(command, (None, 0))
            if run is None or len(args) != count:
                raise HubError(USAGE, EXIT_USAGE)
            body = run(*args)
        except HubError as error:
            code, body = error.code, {"error": str(error)}
        except Exception as error:  # noqa: BLE001 - the Hub shows any failure
            code, body = EXIT_ERROR, {"error": f"{type(error).__name__}: {error}"}
    document = {
        "schema": JSON_SCHEMA,
        "command": command,
        "exitCode": code,
        "saengine": saengine.__version__,
        **body,
    }
    print(json.dumps(document, indent=2, ensure_ascii=False, default=str))
    if code:
        # One line: the Hub takes the last one when it cannot read the document.
        print(" ".join(body["error"].split()), file=sys.stderr)
    return code


if __name__ == "__main__":
    sys.exit(main())
