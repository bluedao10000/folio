"""Reproduce the P1 Python/Blood comparison with explicit engine selection."""
import argparse
import json
import math
import os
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
from peak import measure_process

CLI = ROOT / "tools/companion-pipeline/normalize_pack.py"
LIBRARY = Path(os.environ.get("FOLIO_CHROMA_LIB") or ROOT / ".local/companion-blood/libchroma.dylib")
VALIDATOR = ROOT / "apps/web/scripts/validate-companion-packs.mjs"
ENGINES = ("python", "blood")


def process_stats(engine, stderr, trace):
    root = trace[0][0]
    children = {pid for _, rss in trace for pid in rss if pid != root}
    markers = [line.removeprefix("CHROMA ") for line in stderr.splitlines() if line.startswith("CHROMA ")]
    if engine == "blood":
        if len(markers) != 1:
            raise ValueError(f"Expected one CHROMA record: {stderr}")
        meta = json.loads(markers[0])
        worker, node = meta["worker_pid"], meta["validator_pid"]
        calls = meta["calls"]
        if (meta["engine"] != engine or meta.get("fallback") or meta.get("verdict", "PASS") != "PASS"
                or calls["flood"] <= 0 or calls["flood"] != calls["clean"]
                or len(children) != 2 or children != {worker, node}):
            raise ValueError(f"Unexpected native execution: {meta}, sampled children {children}")
    else:
        # The Python CLI is the pack worker. Its only child is the Node validator.
        if markers or len(children) != 1:
            raise ValueError(f"Unexpected Python execution: {stderr}, sampled children {children}")
        worker = root
        node, = children
        calls = {"flood": 0, "clean": 0}

    validation = [rss for _, rss in trace if node in rss]
    packing = [rss for _, rss in trace if worker in rss and node not in rss]
    overlap = sum(worker in rss for rss in validation)
    if not packing or not validation or bool(overlap) != (engine == "python"):
        raise ValueError(f"{engine}: unexpected pack/validator overlap ({overlap} samples)")
    return dict(root_pid=root, worker_pid=worker, validator_pid=node, calls=calls,
                node_samples=len(validation), overlap_samples=overlap,
                root_peak_bytes=max(r.get(root, 0) for _, r in trace),
                worker_peak_bytes=max(r.get(worker, 0) for _, r in trace),
                node_peak_bytes=max(r[node] for r in validation),
                pack_only_peak_bytes=max(sum(r.values()) for r in packing),
                validation_peak_bytes=max(sum(r.values()) for r in validation))


def sample(engine, directory):
    cmd = [sys.executable, "-B", str(CLI), "--char-dir", str(directory / "input"),
           "--dist-dir", str(directory / "dist"), "--qa-dir", str(directory / "qa")]
    cmd.extend(["--engine", engine])
    trace = []
    metrics, stdout, stderr = measure_process(cmd, trace=trace)
    metrics.update(process_stats(engine, stderr, trace))
    report = json.loads((directory / "qa/qc-report.json").read_text())
    spec = json.loads((directory / "input/spec.json").read_text())
    key = f"{spec['workId']}/{spec['characterId']}"
    version = spec["assetVersion"]
    marker = f"[validate-companion-packs] PASS {key}@{version}: {report['frameCount']} frames,"
    if (report["verdict"] != "PASS" or report["failures"] or report["validatorPassed"] is not True
            or report["assetKey"] != key or report["assetVersion"] != version
            or not report["validatorOutput"].startswith(marker)
            or not stdout.startswith(f"[normalize_pack] PASS {key} ")):
        raise ValueError(f"{engine} failed QC for {key}: {stdout} {stderr} {report['validatorOutput']}")
    return dict(metrics, frames=report["frameCount"], verdict=report["verdict"],
                validator_passed=report["validatorPassed"])


def pair(source, old, order):
    with tempfile.TemporaryDirectory() as scratch:
        root = Path(scratch)
        stage(source, root / "python/input")
        shutil.copytree(root / "python/input", root / "blood/input")
        key = old["case"]
        row = dict(case=key, first=order[0])
        for engine in order:
            row[engine] = sample(engine, root / engine)
        row["pixels"] = compare(root / "python", root / "blood")
        row["atlas_sha256"] = digest(root / "python/dist/atlas.png")
        if (row["atlas_sha256"] != old["atlas_sha256"] or row["pixels"] != old["pixels"]
                or row["python"]["frames"] != old["python"]["frames"]
                or row["blood"]["calls"] != old["blood"]["calls"]):
            raise ValueError(f"{key}: atlas, pixel counts, frames or native calls changed from full")
        return row


def summary(rows):
    result = dict(pairs=len(rows), frames=sum(r["python"]["frames"] for r in rows))
    result["pixels"] = {k: sum(r["pixels"][k] for r in rows) for k in rows[0]["pixels"]}
    for engine in ENGINES:
        group = [r[engine] for r in rows]
        stats = result[engine] = dict(
            first=sum(r["first"] == engine for r in rows),
            calls={k: sum(m["calls"][k] for m in group) for k in ("flood", "clean")},
            with_overlap=sum(m["overlap_samples"] > 0 for m in group),
            overlap_samples=sum(m["overlap_samples"] for m in group),
            min_node_samples=min(m["node_samples"] for m in group),
            qc_passed=sum(m["verdict"] == "PASS" and m["validator_passed"] for m in group))
        for metric in ("wall_s", "tree_peak_bytes", "root_peak_bytes", "worker_peak_bytes",
                       "node_peak_bytes", "pack_only_peak_bytes", "validation_peak_bytes"):
            values = sorted(m[metric] for m in group)
            stats[metric] = dict(median=statistics.median(values),
                                 p95=values[math.ceil(.95 * len(values)) - 1], max=values[-1])
            if metric == "wall_s":
                stats[metric]["total"] = sum(values)
    python, blood = result["python"], result["blood"]
    time_saved = 1 - blood["wall_s"]["total"] / python["wall_s"]["total"]
    memory_ratio = blood["tree_peak_bytes"]["median"] / python["tree_peak_bytes"]["median"]
    result["comparison"] = dict(
        total_time_saved_fraction=time_saved, median_tree_peak_ratio=memory_ratio,
        median_speedup=statistics.median(r["python"]["wall_s"] / r["blood"]["wall_s"] for r in rows),
        faster=sum(r["blood"]["wall_s"] < r["python"]["wall_s"] for r in rows),
        lower_peak=sum(r["blood"]["tree_peak_bytes"] < r["python"]["tree_peak_bytes"] for r in rows),
        passed=time_saved >= .30 and memory_ratio <= 1)
    return result


def run(lab, output):
    baseline = lab / "full/pairs.jsonl"
    previous = [json.loads(line) for line in baseline.read_text().splitlines()]
    inputs = sources(True)
    if len(previous) != 70 or [r["case"] for r in previous] != list(inputs):
        raise ValueError("Expected the same 70 inputs as full/pairs.jsonl")
    versions = dict(system=platform.platform(), python=sys.version,
                    numpy=np.__version__, pillow=PIL.__version__,
                    node=subprocess.check_output(["node", "--version"], text=True).strip(),
                    blood=subprocess.check_output(["blood", "--version"], text=True).strip(),
                    library_sha256=digest(LIBRARY), validator_sha256=digest(VALIDATOR),
                    normalizer_sha256=digest(CLI), baseline_sha256=digest(baseline),
                    pipeline_sha256={name: digest(CLI.with_name(name)) for name in
                                     ("normalize_pack.py", "pack_cli.py", "pack_worker.py", "blood_chroma.py")})
    output.mkdir(parents=True, exist_ok=False)
    (output / "versions.json").write_text(json.dumps(versions, indent=2))
    rows = []
    with (output / "pairs.jsonl").open("x") as f:
        for i, old in enumerate(previous):
            key = old["case"]
            row = pair(inputs[key], old, ENGINES if i % 2 == 0 else ENGINES[::-1])
            rows.append(row)
            print(json.dumps(row), file=f, flush=True)
            print(f"{i + 1}/{len(inputs)} {key}", *(f"{e} {row[e]['wall_s']:.2f}s "
                  f"{row[e]['tree_peak_bytes']/2**20:.1f}MiB" for e in ENGINES), flush=True)
    totals = summary(rows)
    (output / "summary.json").write_text(json.dumps(totals, indent=2))
    print(json.dumps(totals, indent=2))
    if not totals["comparison"]["passed"]:
        raise SystemExit("P1 requires >=30% total time savings and no median tree RSS increase")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lab", type=Path, help="previous experiment containing full/pairs.jsonl")
    parser.add_argument("output", type=Path, help="a new directory")
    args = parser.parse_args()
    run(args.lab, args.output)
