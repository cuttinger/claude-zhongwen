#!/usr/bin/env python3
"""Copy the data of the Android app into data/: cards, strokes, parts, stories, recordings and sounds.

The Android project (../HanziCards) is the source of truth; run this again after changing its data.
"""
import hashlib
import json
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
MAIN = HERE.parent / "HanziCards" / "app" / "src" / "main"
ASSETS = MAIN / "assets"
RAW = MAIN / "res" / "raw"


def main():
    data = HERE / "data"
    if data.exists():
        shutil.rmtree(data)
    data.mkdir()
    for name in ["cards.json", "related.json", "parts.json"]:
        shutil.copy2(ASSETS / name, data / name)
    for sub in ["strokes", "audio"]:
        shutil.copytree(ASSETS / sub, data / sub)
    for name in ["radicals.txt", "memory.txt", "stories.txt"]:
        shutil.copy2(RAW / name, data / name)
    # Not in the Android app: the English meaning of each character.
    shutil.copy2(HERE / "tools" / "meanings.txt", data / "meanings.txt")
    sounds = data / "audio" / "effects"
    sounds.mkdir()
    for f in RAW.glob("*.wav"):
        shutil.copy2(f, sounds / f.name)
    write_lists()
    files = sum(1 for _ in data.rglob("*") if _.is_file())
    size = sum(f.stat().st_size for f in data.rglob("*") if f.is_file())
    print(f"{files} files, {size / 1e6:.0f} MB")


# What the offline copy holds, in groups the page can fetch one by one (data/files.json),
# and the app's own files with a version that changes with them (shell.js, read by sw.js).
GROUPS = {
    "base": lambda p: p.parent.name == "data" or p.parent.name == "effects",
    "strokes": lambda p: p.parent.name == "strokes" and p.suffix == ".json",
    "sounds": lambda p: p.parent.name in ("syllables", "initials", "finals") or (p.parent.name == "strokes" and p.suffix == ".wav"),
    "stories": lambda p: p.parent.name == "stories",
    "words": lambda p: p.parent.name == "words",
}
SHELL_DIRS = ["ui", "ui/screens", "core"]
SHELL_FILES = ["index.html", "manifest.webmanifest", "icon.png", "icon-512.png"]


def write_lists():
    data = HERE / "data"
    groups = {g: [] for g in GROUPS}
    for f in sorted(data.rglob("*")):
        if not f.is_file() or f.name == "files.json":
            continue
        for g, test in GROUPS.items():
            if test(f):
                groups[g].append([str(f.relative_to(HERE)), f.stat().st_size])
                break
    (data / "files.json").write_text(json.dumps(groups, ensure_ascii=False, separators=(",", ":")))
    write_shell()


def write_shell():
    """shell.js: the app's own files and a version from their contents, so a change makes a new offline copy."""
    files = [f for f in SHELL_FILES if (HERE / f).exists()]
    for d in SHELL_DIRS:
        files += sorted(str(p.relative_to(HERE)) for p in (HERE / d).glob("*") if p.suffix in (".js", ".css"))
    digest = hashlib.sha1()
    for f in files:
        digest.update(f.encode())
        digest.update((HERE / f).read_bytes())
    files_json = json.dumps(["./"] + files, ensure_ascii=False)
    data = json.dumps(data_versions(), separators=(",", ":"))
    (HERE / "shell.js").write_text(f"// Written by tools/build.py: the app's own files, for the offline copy,\n"
                                   f"// and a version of each group of data: a group whose files change is fetched anew.\n"
                                   f"self.VERSION = \"{digest.hexdigest()[:12]}\";\nself.SHELL = {files_json};\nself.DATA = {data};\n")
    # A browser looks for a new version in sw.js itself; what it imports may come from a cache or not be compared
    # at all. So sw.js names the version of shell.js, and changes with it.
    sw = HERE / "sw.js"
    mark = hashlib.sha1((HERE / "shell.js").read_bytes()).hexdigest()[:12]
    text, n = re.subn(r'importScripts\("shell\.js[^"]*"\)', f'importScripts("shell.js?v={mark}")', sw.read_text())
    assert n == 1, "sw.js does not import shell.js"
    sw.write_text(text)
    print("shell", digest.hexdigest()[:12], len(files), "files; data", data)


def data_versions():
    """For each group of data/files.json, a hash of its files' names and contents."""
    groups = json.loads((HERE / "data" / "files.json").read_text())
    out = {}
    for g, files in groups.items():
        digest = hashlib.sha1()
        for name, _ in files:
            digest.update(name.encode())
            digest.update((HERE / name).read_bytes())
        out[g] = digest.hexdigest()[:10]
    return out


if __name__ == "__main__":
    import sys
    if sys.argv[1:] == ["--shell"]:
        write_shell()
        raise SystemExit
    main()
