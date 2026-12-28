"""P0: compare inline Python, deferred Python and deferred Blood on the same 70 packs."""
import argparse
import json
import math
import platform
import shutil
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import PIL

from bench import compare, digest
from inputs import ROOT, sources, stage
from p0_job import VALIDATOR
from peak import measure

JOB = Path(__file__).with_name("p0_job.py").resolve()
# Balance both position and pairwise order in each six consecutive packs.
ORDERS = ("ABC", "BCA", "CAB", "CBA", "ACB", "BAC")


def sample(group, library, directory):
    trace = []
    result = measure([sys.executable, "-B", str(JOB), group, str(library), str(directory)],
                     trace=trace)
    worker = result["worker_pid"]
    # The only other descendant in A is the normalizer's synchronous Node command.
    others = {pid for root, rss in trace for pid in rss if pid not in (root, worker)}
    if len(others) != 1 or (group != "A" and others != {result["node_pid"]}):
        raise RuntimeError(f"{group}: missing or unexpected validator process: {others}")
    node, = others
    node_rows = [rss for _, rss in trace if node in rss]
    overlap = sum(worker in rss for rss in node_rows)
    worker_rows = [rss for _, rss in trace if worker in rss and node not in rss]
    if not worker_rows or (overlap > 0) != (group == "A"):
        raise RuntimeError(f"{group}: unexpected process overlap ({overlap} samples)")
    result.update(node_pid=node, node_samples=len(node_rows), overlap_samples=overlap,
                  pack_only_peak_bytes=max(sum(r.values()) for r in worker_rows),
                  validation_peak_bytes=max(sum(r.values()) for r in node_rows),
                  node_peak_bytes=max(r[node] for r in node_rows),
                  without_coordinator_peak_bytes=max(sum(r.values()) - r.get(root, 0)
                                                     for root, r in trace))
    return result


def triplet(key, source, order, library, previous):
    with tempfile.TemporaryDirectory() as scratch:
        root = Path(scratch)
        stage(source, root / "A/input")
        for group in "BC":
            shutil.copytree(root / "A/input", root / group / "input")
        row = dict(case=key, order=order)
        for group in order:
            row[group] = sample(group, library, root / group)
        for group in "BC":
            row["A_vs_" + group] = compare(root / "A", root / group)
        row["atlas_sha256"] = digest(root / "A/dist/atlas.png")
        if row["atlas_sha256"] != previous["atlas_sha256"]:
            raise ValueError(f"{key}: atlas differs from original experiment")
        if row["C"]["calls"] != previous["blood"]["calls"]:
            raise ValueError(f"{key}: native call count changed")
        return row


def stats(rows):
    totals = dict(cases=len(rows), frames=sum(r["A"]["frames"] for r in rows))
    for name in ("A_vs_B", "A_vs_C"):
        totals[name] = {k: sum(r[name][k] for r in rows) for k in rows[0][name]}
    for group in "ABC":
        info = totals[group] = {}
        for metric in ("wall_s", "tree_peak_bytes", "without_coordinator_peak_bytes",
                       "self_peak_bytes", "pack_only_peak_bytes", "validation_peak_bytes",
                       "node_peak_bytes", "coordinator_peak_bytes"):
            values = sorted(r[group][metric] for r in rows)
            info[metric] = dict(median=statistics.median(values),
                                p95=values[math.ceil(.95 * len(values)) - 1], max=values[-1])
            if metric == "wall_s":
                info[metric]["total"] = sum(values)
        info["with_overlap"] = sum(r[group]["overlap_samples"] > 0 for r in rows)
        info["min_node_samples"] = min(r[group]["node_samples"] for r in rows)
    return totals


def run(lab, output):
    library = (lab / "libchroma.dylib").resolve()
    previous = [json.loads(line) for line in (lab / "full/pairs.jsonl").read_text().splitlines()]
    inputs = sources(True)
    if len(previous) != 70 or [r["case"] for r in previous] != list(inputs):
        raise ValueError("Expected the same 70 inputs as the original experiment")
    hashes = dict(library_sha256=digest(library), validator_sha256=digest(VALIDATOR),
                  normalizer_sha256=digest(ROOT / "tools/companion-pipeline/normalize_pack.py"))
    expected = json.loads((lab / "full/summary.json").read_text())["versions"]
    if any(hashes[k] != expected[k] for k in hashes):
        raise ValueError("Library, validator or normalizer changed")
    output.mkdir(parents=True, exist_ok=False)
    versions = dict(hashes, system=platform.platform(), python=sys.version,
                    numpy=np.__version__, pillow=PIL.__version__,
                    node=subprocess.check_output(["node", "--version"], text=True).strip(),
                    blood=subprocess.check_output(["blood", "--version"], text=True).strip())
    (output / "versions.json").write_text(json.dumps(versions, indent=2))
    rows = []
    with (output / "triplets.jsonl").open("x") as f:
        for i, old in enumerate(previous):
            key = old["case"]
            order = ORDERS[i % len(ORDERS)]
            row = triplet(key, inputs[key], order, library, old)
            rows.append(row)
            print(json.dumps(row), file=f, flush=True)
            print(i + 1, key, order, *(f"{g} {row[g]['wall_s']:.2f}s "
                  f"{row[g]['tree_peak_bytes']/2**20:.1f}MiB" for g in "ABC"), flush=True)
    (output / "summary.json").write_text(json.dumps(stats(rows), indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lab", type=Path, help="previous experiment with full/ and libchroma.dylib")
    parser.add_argument("output", type=Path, help="a new directory")
    args = parser.parse_args()
    run(args.lab, args.output)
