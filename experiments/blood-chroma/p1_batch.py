"""Compare P1 against the original compiler, or P2 default against both forced engines."""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from bench import compare, digest
from inputs import ROOT, sources, stage
from peak import measure_process

PIPELINE = Path("tools/companion-pipeline")
VALIDATOR = Path("apps/web/scripts/validate-companion-packs.mjs")
EXAMPLE_KEY = "apothecary-diaries-s3-2026/maomao"


def original_checkout(directory, ref, versions):
    # Use only the tracked local scripts, with their original repo-relative layout.
    for path in (PIPELINE / "normalize_pack.py", PIPELINE / "run_batch.py", VALIDATOR):
        target = directory / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(subprocess.check_output(["git", "show", f"{ref}:{path}"], cwd=ROOT))
    if (digest(directory / PIPELINE / "normalize_pack.py") != versions["normalizer_sha256"]
            or digest(directory / VALIDATOR) != versions["validator_sha256"]
            or digest(ROOT / VALIDATOR) != versions["validator_sha256"]
            or digest(directory / PIPELINE / "run_batch.py") != digest(ROOT / PIPELINE / "run_batch.py")):
        raise ValueError("Pre-P1 compiler, batch wrapper or validator hash mismatch")


def batch(root, workspace, output, mode, expected):
    cmd = [sys.executable, "-B", str(root / PIPELINE / "run_batch.py"),
           "normalize", "--workspace", str(workspace)]
    if mode in ("python", "blood"):
        cmd.extend(["--engine", mode])
    print(f"Starting {mode} with {len(expected)} characters", flush=True)
    metrics, stdout, stderr = measure_process(cmd)
    (output / f"{mode}.log").write_text(stdout + stderr)
    passed = [line.split()[2] for line in stdout.splitlines() if line.startswith("[normalize_pack] PASS ")]
    events = [json.loads(line.removeprefix("CHROMA ")) for line in stderr.splitlines()
              if line.startswith("CHROMA ")]
    if (sorted(passed) != sorted(expected) or "summary: passed=70, failed=0, skipped=0" not in stdout
            or len(events) != (70 if mode in ("default", "blood") else 0)):
        raise ValueError(f"{mode}: unexpected batch results")
    for event in events:
        old = expected[event["assetKey"]]
        if (event["engine"] != "blood" or event["verdict"] != "PASS" or event.get("fallback")
                or event["calls"] != old["blood"]["calls"] or not event["validator_pid"]
                or event["worker_pid"] == event["validator_pid"]):
            raise ValueError(event)
    if events and sorted(e["assetKey"] for e in events) != sorted(expected):
        raise ValueError("Native event keys differ from the original sample")
    metrics["passed"] = len(passed)
    metrics["native_calls"] = {kind: sum(e["calls"][kind] for e in events) for kind in ("flood", "clean")}
    print(mode, metrics, flush=True)
    return metrics


def view(workspace, key):
    # Reuse the single-character pixel and byte comparator without copying images.
    target = workspace / "comparison" / key
    target.mkdir(parents=True)
    for folder, name in (("characters", "input"), ("dist", "dist"), ("qa", "qa")):
        (target / name).symlink_to(workspace / folder / key, target_is_directory=True)
    return target


def run(lab, output, ref, p2=False):
    original = json.loads((lab / "full/summary.json").read_text())
    rows = [json.loads(line) for line in (lab / "full/pairs.jsonl").read_text().splitlines()]
    inputs = sources(True)
    if len(rows) != 70 or [r["case"] for r in rows] != list(inputs):
        raise ValueError("Expected the original 70 sources")
    expected = {EXAMPLE_KEY if r["case"] == "example" else r["case"]: r for r in rows}
    output.mkdir(parents=True, exist_ok=False)
    baseline, candidate = ("python", "default") if p2 else ("before", "blood")
    with tempfile.TemporaryDirectory(prefix="folio-chroma-batch-") as tmp:
        scratch = Path(tmp).resolve()
        before, blood = scratch / baseline, scratch / "blood"
        if not p2:
            original_checkout(scratch, ref, original["versions"])
        for key, row in expected.items():
            stage(inputs[row["case"]], before / "characters" / key)
        shutil.copytree(before, blood)
        result = dict(reference="--engine python" if p2 else ref, passed=0, frames=0, pixels={},
                      pipeline_sha256={p.name: digest(p) for p in (ROOT / PIPELINE).glob("*.py")},
                      validator_sha256=digest(ROOT / VALIDATOR))
        if p2:
            from p1 import LIBRARY
            result["library_sha256"] = digest(LIBRARY)
            shutil.copytree(before, scratch / "default")
            result["default"] = batch(ROOT, scratch / "default", output, "default", expected)
        result[baseline] = batch(ROOT if p2 else scratch, before, output, baseline, expected)
        result["blood"] = batch(ROOT, blood, output, "blood", expected)
        for key, row in expected.items():
            a, b = view(before, key), view(blood, key)
            pixels = compare(a, b)
            if p2 and compare(a, view(scratch / "default", key)) != pixels:
                raise ValueError(f"Default output counts differ for {key}")
            qc = json.loads((a / "qa/qc-report.json").read_text())
            marker = f"[validate-companion-packs] PASS {key}@{qc['assetVersion']}:"
            if (pixels != row["pixels"] or digest(a / "dist/atlas.png") != row["atlas_sha256"]
                    or not qc["validatorPassed"] or not qc["validatorOutput"].startswith(marker)
                    or qc["verdict"] != "PASS" or qc["failures"]):
                raise ValueError(key)
            result["passed"] += 1
            result["frames"] += qc["frameCount"]
            for name, count in pixels.items():
                result["pixels"][name] = result["pixels"].get(name, 0) + count
        result["time_saved"] = 1 - result[candidate]["wall_s"] / result[baseline]["wall_s"]
        result["peak_saved"] = 1 - result[candidate]["tree_peak_bytes"] / result[baseline]["tree_peak_bytes"]
        (output / "summary.json").write_text(json.dumps(result, indent=2))
        print(json.dumps(result, indent=2))
        if result["time_saved"] < .30 or result["peak_saved"] < 0:
            raise SystemExit("Full batch exceeded the performance limits")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lab", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--ref", default="7d67e8331112b856f64297ab4997ef2a384ebda6")
    parser.add_argument("--p2", action="store_true", help="Compare no engine flag, forced Python and forced Blood")
    args = parser.parse_args()
    run(args.lab, args.output, args.ref, args.p2)
