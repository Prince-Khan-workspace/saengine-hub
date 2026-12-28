# SAEngine: Structural Analysis Engine
# Copyright (C) 2026 SAEngine contributors
# SPDX-License-Identifier: AGPL-3.0-only
"""The Hub's engine (:mod:`saengine.pipeline.hub`) with only the files and packages the Hub gets.

It runs as the Hub starts it, ``python -I -m saengine.pipeline.hub``, from a folder with the shared
core and the Hub's three pipeline files, where every package that programs/hub/pyproject.toml does
not bring cannot be imported. Its answers must be those of ``saengine <command> --json``, and its
projects the same files.
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from importlib import metadata
from pathlib import Path
from typing import Any

import pytest

from saengine.pipeline import hub

REPO = Path(__file__).parents[2]
PACKAGE = REPO / "python/src/saengine"
SAMPLE = REPO / "workbench/resources/saengine/samples/Sample Frame"
PROJECT = REPO / "programs/hub/pyproject.toml"
#: What the Hub has of the package it shares with the single app's Run All and exports.
PIPELINE = {"__init__.py", "status.py", "hub.py"}

# The Hub's own tree has no command line to compare with.
full_engine = pytest.mark.skipif(
    not (PACKAGE / "cli").is_dir() or not PROJECT.is_file(),
    reason="only in the saengine repository",
)

FORM = {
    "gridsX": [6000, 5000],
    "gridsY": [5000, 5000],
    "storyCount": 4,
    "typicalHeight": 3200,
    "location": "dhaka",
    "occupancy": "residential",
}
EUROCODES = {
    "codePack": "eurocodes",
    "location": None,
    "zoneCoefficient": 0.05,
    "windSpeed": 26,
}
BUILDINGS = {
    "frame": {"system": "rcFrame", "footing": "isolated"},
    "walls on a mat": {"system": "rcFrameWithWalls", "footing": "mat"},
    "flat slab": {"system": "flatSlab", "footing": "isolated"},
    "steel": {"system": "steelMomentFrame", "footing": "isolated", "occupancy": "office"},
    "second code pack": {"system": "rcFrame", "footing": "isolated", **EUROCODES},
}


def _installed_for_the_hub() -> set[str]:
    """The packages (import names) that programs/hub/pyproject.toml brings, with theirs."""
    import tomllib

    def name(requirement: str) -> str:
        return re.match(r"[\w.-]+", requirement)[0].lower().replace("_", "-")

    project = tomllib.loads(PROJECT.read_text(encoding="utf-8"))["project"]
    todo, found = [name(r) for r in project["dependencies"]], set()
    while todo:
        package = todo.pop()
        if package not in found:
            found.add(package)
            needs = metadata.requires(package) or []
            todo += [name(r) for r in needs if "extra ==" not in r and _wanted(r)]
    return {m for m, ds in metadata.packages_distributions().items() for d in ds
            if d.lower().replace("_", "-") in found}  # fmt: skip


def _wanted(requirement: str) -> bool:
    """Whether a requirement counts here: its package is installed (markers for other systems)."""
    try:
        metadata.version(re.match(r"[\w.-]+", requirement)[0])
    except metadata.PackageNotFoundError:
        return False
    return True


@pytest.fixture(scope="module")
def hub_only(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """The Hub's source folder and a start script that hides everything else."""
    path = REPO / "scripts/ci/check_imports.py"
    spec = importlib.util.spec_from_file_location("check_imports", path)
    assert spec and spec.loader
    rule = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(rule)
    source = tmp_path_factory.mktemp("hub-only")
    for file in PACKAGE.rglob("*"):
        place = file.relative_to(PACKAGE)
        if file.is_dir() or "__pycache__" in place.parts:
            continue
        module = rule.module_name(file if file.suffix == ".py" else file.parent / "x.py", PACKAGE)
        mine = place.parts[0] == "pipeline" and place.name in PIPELINE
        if mine or rule.owner(module) == "shared":
            target = source / "saengine" / place
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(file, target)
    allowed = sorted(_installed_for_the_hub() | {"saengine"})
    # Only packages that are installed here are hidden, so an optional import of one that is not
    # fails by itself, as in the Hub.
    hidden = sorted(set(metadata.packages_distributions()) - set(allowed))
    (source / "start.py").write_text(
        "import runpy, sys\n"
        f"HIDDEN = frozenset({hidden!r})\n"
        "class Hide:\n"
        "    def find_spec(self, name, path=None, target=None):\n"
        "        if name.partition('.')[0] in HIDDEN:\n"
        "            raise ModuleNotFoundError(f'No module named {name!r}', name=name)\n"
        "sys.meta_path.insert(0, Hide())\n"
        f"sys.path.insert(0, {str(source)!r})\n"
        "import saengine\n"
        f"assert saengine.__file__.startswith({str(source)!r}), saengine.__file__\n"
        "runpy.run_module('saengine.pipeline.hub', run_name='__main__', alter_sys=True)\n",
        encoding="utf-8",
    )
    return source / "start.py"


def _run(command: list[str], *args: str) -> tuple[int, dict[str, Any], str]:
    done = subprocess.run(
        [sys.executable, *command, *args, "--json"],
        check=False,
        capture_output=True,
        encoding="utf-8",
    )
    # The whole of stdout is the document.
    return done.returncode, json.loads(done.stdout), done.stderr


def _both(start: Path, *args: str) -> tuple[dict[str, Any], dict[str, Any]]:
    code, mine, log = _run(["-I", str(start)], *args)
    assert code == 0, (mine, log)
    code, full, log = _run(["-m", "saengine.cli"], *args)
    assert code == 0, (full, log)
    return mine, full


def _files(root: Path) -> dict[str, bytes]:
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()}


@full_engine
def test_status_is_the_full_engines_and_writes_nothing(hub_only: Path, tmp_path: Path) -> None:
    root = tmp_path / "Sample Frame"
    shutil.copytree(SAMPLE, root)
    before = {p: p.stat().st_mtime_ns for p in root.rglob("*")}
    mine, full = _both(hub_only, "status", str(root))
    assert mine == full
    assert len(mine["parts"]) == 11 and mine["next"]
    assert {p: p.stat().st_mtime_ns for p in root.rglob("*")} == before


@full_engine
@pytest.mark.parametrize(
    "kind",
    [k if k in ("frame", "second code pack") else pytest.param(k, marks=pytest.mark.slow)
     for k in BUILDINGS],
)  # fmt: skip
def test_a_new_building_is_the_full_engines(hub_only: Path, tmp_path: Path, kind: str) -> None:
    from saengine.pipeline.validate import validate_project
    from saengine.project.folder import open_project

    form = {k: v for k, v in {"name": "Tower", **FORM, **BUILDINGS[kind]}.items() if v is not None}
    spec = tmp_path / "spec.json"
    spec.write_text(json.dumps(form), encoding="utf-8")
    # The Hub's folder for projects may not exist yet.
    folders = tmp_path / "hub" / "Projects", tmp_path / "full" / "Projects"
    code, mine, log = _run(["-I", str(hub_only)], "new-building", str(spec), str(folders[0]))
    assert code == 0, (mine, log)
    code, full, log = _run(["-m", "saengine.cli"], "new-building", str(spec), str(folders[1]))
    assert code == 0, (full, log)

    roots = [Path(d["newBuilding"]["root"]) for d in (mine, full)]
    assert roots == [f / "Tower" for f in folders]
    text = json.dumps(mine).replace(json.dumps(str(folders[0]))[1:-1],
                                    json.dumps(str(folders[1]))[1:-1])  # fmt: skip
    assert json.loads(text) == full
    made, expected = (_files(r) for r in roots)
    # The manifest has the time it was made.
    manifests = [json.loads(f.pop("Tower.saengine")) for f in (made, expected)]
    assert all(m.pop("created") for m in manifests) and manifests[0] == manifests[1]
    assert made == expected
    assert [p for p in validate_project(open_project(roots[0])) if p.errors] == []


def _main(capsys: pytest.CaptureFixture[str], *args: str) -> tuple[int, dict[str, Any], str]:
    code = hub.main([*args, "--json"])
    out, err = capsys.readouterr()
    return code, json.loads(out), err.rstrip().splitlines()[-1] if err.strip() else ""


def test_failures_are_told_in_the_document_and_on_stderr(
    capsys: pytest.CaptureFixture[str], tmp_path: Path
) -> None:
    broken, wrong, taken = (tmp_path / f"{n}.json" for n in ("broken", "wrong", "taken"))
    broken.write_text("{", encoding="utf-8")
    wrong.write_text(json.dumps({**FORM, "name": "A", "system": "tent"}), encoding="utf-8")
    taken.write_text(json.dumps({**FORM, "name": "Taken", "system": "rcFrame"}), encoding="utf-8")
    (tmp_path / "Taken").mkdir()
    (tmp_path / "Taken/notes.txt").write_text("mine", encoding="utf-8")
    parent = str(tmp_path)
    for args, part in (
        ((), "usage:"),
        (("run-all", parent), "usage:"),
        (("status",), "usage:"),
        (("status", str(tmp_path / "none")), "does not exist"),
        (("new-building", str(tmp_path / "none.json"), parent), "does not exist"),
        (("new-building", str(broken), parent), "is not a JSON file"),
        (("new-building", str(wrong), parent), "not valid"),
        (("new-building", str(taken), parent), "is not empty"),
    ):
        code, document, last = _main(capsys, *args)
        assert code == document["exitCode"] != 0, args
        assert part in document["error"], args
        assert last == " ".join(document["error"].split()), args
        assert "parts" not in document and "newBuilding" not in document
    assert os.listdir(tmp_path / "Taken") == ["notes.txt"]


def test_stdout_is_only_the_document(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    def talkative(root: str) -> dict[str, Any]:
        print("a library says something")
        if root == "bad":
            raise RuntimeError("two\nlines")
        return {"parts": [], "next": None}

    monkeypatch.setitem(hub.COMMANDS, "status", (talkative, 1))
    code, document, last = _main(capsys, "status", "good")
    assert (code, document["parts"], last) == (0, [], "a library says something")
    code, document, last = _main(capsys, "status", "bad")
    assert (code, document["error"], last) == (3, "RuntimeError: two\nlines", "RuntimeError: two lines")  # fmt: skip


def test_a_run_loads_no_other_program_and_no_actions() -> None:
    script = (
        "import sys\n"
        "from saengine.pipeline import hub\n"
        f"assert hub.main(['status', {str(SAMPLE)!r}]) == 0\n"
        "print(' '.join(sorted(sys.modules)), file=sys.stderr)\n"
    )
    done = subprocess.run(
        [sys.executable, "-c", script], check=False, capture_output=True, encoding="utf-8"
    )
    assert done.returncode == 0, done.stderr
    loaded = set(done.stderr.splitlines()[-1].split())
    packages = {m.split(".")[1] for m in loaded if m.startswith("saengine.")}
    assert packages <= {"codes", "design", "geo", "ground", "i18n", "jobs", "jsonable", "library",
                        "pipeline", "project", "services", "store", "structural", "units"}  # fmt: skip
    # Slow to import, and not needed to read a status.
    heavy = {"scipy", "matplotlib", "sectionproperties", "concreteproperties", "ezdxf", "openpyxl"}
    assert not heavy & loaded
