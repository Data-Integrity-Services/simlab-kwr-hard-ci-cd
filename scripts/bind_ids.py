"""Rewrite environment-specific ids under fabric/ for one target environment.

Usage: python scripts/bind_ids.py <DEV|TEST|PROD>
Removes the folders listed in exclude_folders (they stay in DEV only), then reads
bindings.yml and the repository variables passed in ALL_VARS (JSON of the
GitHub `vars` context). For every binding, any value that belongs to another
environment is replaced with the target environment's value.
"""
import json
import os
import pathlib
import shutil
import sys

import yaml

ENVS = ("DEV", "TEST", "PROD")
TEXT_SUFFIXES = {".py", ".json", ".pq", ".tmdl", ".sql", ".sqlproj", ".pbism", ".platform", ".yml", ".yaml", ".txt", ".md"}

target = sys.argv[1].upper()
if target not in ENVS:
    sys.exit(f"target must be one of {ENVS}")

all_vars = json.loads(os.environ.get("ALL_VARS", "{}"))
config = yaml.safe_load(open(os.environ.get("BINDINGS", "bindings.yml")))
names = config["bindings"]
exclude = {name.lower() for name in config.get("exclude_folders") or []}

# Folders that stay in DEV only (for example archive) are removed before binding.
removed = []
if target != "DEV":
    for folder in sorted(pathlib.Path("fabric").rglob("*"), key=lambda p: len(p.parts)):
        if folder.is_dir() and folder.name.lower() in exclude and folder.exists():
            removed += [p.as_posix() for p in folder.iterdir() if p.is_dir()]
            shutil.rmtree(folder)

SKIP = {"fabric/parameter.yml"}   # used by the fabric-cicd deploy, not by Git sync
files = [p for p in pathlib.Path("fabric").rglob("*")
         if p.is_file() and p.as_posix() not in SKIP
         and (p.suffix in TEXT_SUFFIXES or p.name == ".platform")]

summary, missing = [], []
for name in names:
    new = all_vars.get(f"{target}_{name}", "").strip()
    if not new:
        missing.append(f"{target}_{name}")
        continue
    olds = {all_vars.get(f"{e}_{name}", "").strip() for e in ENVS if e != target} - {"", new}
    count = 0
    for f in files:
        with open(f, encoding="utf-8", newline="") as fh:   # keep CRLF/LF as they are
            text = fh.read()
        changed = text
        for old in olds:
            changed = changed.replace(old, new)
        if changed != text:
            count += sum(text.count(o) for o in olds)
            with open(f, "w", encoding="utf-8", newline="") as fh:
                fh.write(changed)
    summary.append((name, count))

lines = [f"Bindings applied for **{target}**:", "", "| Binding | Replacements |", "|---|---|"]
lines += [f"| {n} | {c} |" for n, c in summary]
if removed:
    lines += ["", "Removed (DEV only): " + ", ".join(f"`{r}`" for r in removed)]
if missing:
    lines += ["", "Not set (left unchanged): " + ", ".join(f"`{m}`" for m in missing)]
report = "\n".join(lines)
print(report)
pathlib.Path("bind_report.md").write_text(report + "\n", encoding="utf-8")
