"""Time fresh, serial pack processes and compare all deliverables outside timing."""
import argparse
import hashlib
import json
import platform
import shutil
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import PIL
from PIL import Image

from inputs import ROOT, command, sources, stage
from peak import measure


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def compare(a, b):
    files = ["dist/atlas.png", "dist/fallback.png", "qa/contact-sheet.png",
             "dist/atlas.json", "dist/character.json", "qa/qc-report.json"]
    actions = json.loads((a / "input/spec.json").read_text())["actions"]
    sheets = [f"input/raw_rgba/{action['tag']}.png" for action in actions]
    if not sheets:
        raise ValueError("Empty action list")
    counts = dict(raw_rgba=0, atlas=0, fallback=0, contact=0, different=0)
    for rel in sheets + files:
        left, right = a / rel, b / rel
        if rel.endswith(".png"):
            with Image.open(left) as im_a, Image.open(right) as im_b:
                if im_a.mode != im_b.mode or im_a.size != im_b.size:
                    raise ValueError(f"{rel}: mismatching pixel formats")
                x, y = np.array(im_a.convert("RGBA")), np.array(im_b.convert("RGBA"))
            unequal = np.any(x != y, axis=2)
            key = "raw_rgba" if rel in sheets else left.stem.split("-")[0]
            counts[key] += unequal.size
            if unequal.any():
                row, col = np.argwhere(unequal)[0]
                raise ValueError(f"{rel}: {unequal.sum()} different pixels, first at x={col}, y={row}")
        if left.read_bytes() != right.read_bytes():
            raise ValueError(f"{rel}: files differ")
    return counts


def pair(source, library, order):
    with tempfile.TemporaryDirectory() as scratch:
        root = Path(scratch)
        stage(source, root / "python/input")
        # Both sides start with identical files. Never reuse a previously cleaned sheet.
        shutil.copytree(root / "python/input", root / "blood/input")
        row = {"first": order[0]}
        for mode in order:
            row[mode] = measure(command(mode, library, root / mode))
        row["pixels"] = compare(root / "python", root / "blood")
        row["atlas_sha256"] = digest(root / "python/dist/atlas.png")
        return row


def summary(rows):
    result = dict(pairs=len(rows), frames=sum(r["python"]["frames"] for r in rows))
    result["pixels"] = {k: sum(r["pixels"][k] for r in rows) for k in rows[0]["pixels"]}
    for mode in ("python", "blood"):
        result[mode] = {}
        for metric in ("wall_s", "compile_s", "self_peak_bytes", "tree_peak_bytes"):
            values = [r[mode][metric] for r in rows]
            stats = dict(median=statistics.median(values), max=max(values))
            if metric.endswith("_s"):
                stats["total"] = sum(values)
            result[mode][metric] = stats
    return result


def run(args):
    inputs = sources(args.local)
    library = args.library.resolve()
    args.output.mkdir(parents=True, exist_ok=False)
    versions = dict(system=platform.platform(), python=sys.version, pillow=PIL.__version__,
                    numpy=np.__version__, node=subprocess.check_output(["node", "--version"], text=True).strip(),
                    blood=subprocess.check_output(["blood", "--version"], text=True).strip(),
                    library_sha256=digest(library),
                    normalizer_sha256=digest(ROOT / "tools/companion-pipeline/normalize_pack.py"),
                    validator_sha256=digest(ROOT / "apps/web/scripts/validate-companion-packs.mjs"))
    rows = []
    with (args.output / "pairs.jsonl").open("x") as out:
        for i in range(args.rounds):
            for j, (key, source) in enumerate(inputs.items()):
                order = ["python", "blood"] if (i + j) % 2 == 0 else ["blood", "python"]
                row = dict(case=key, round=i + 1, **pair(source, library, order))
                rows.append(row)
                print(json.dumps(row), file=out, flush=True)
                print(f"{len(rows)}/{len(inputs) * args.rounds} {key}  "
                      f"{row['python']['wall_s']:.3f}s → {row['blood']['wall_s']:.3f}s", flush=True)
    totals = summary(rows)
    (args.output / "summary.json").write_text(json.dumps(dict(versions=versions, totals=totals), indent=2))
    print(json.dumps(totals, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("library", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--local", action="store_true")
    parser.add_argument("--rounds", type=int, default=1)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")
    run(args)
