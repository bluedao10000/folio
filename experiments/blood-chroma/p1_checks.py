"""P1 CLI checks using real Maomao sheets, the native library and the Node validator."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from inputs import EXAMPLE, ROOT, stage

TOOLS = ROOT / "tools/companion-pipeline"
KEY = "apothecary-diaries-s3-2026/maomao"


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def run(*args, missing=None, error=None):
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
    if missing is not None:
        env["FOLIO_CHROMA_LIB"] = str(missing)
    proc = subprocess.run([sys.executable, "-B", *args], text=True, capture_output=True,
                          env=env, timeout=120)
    if error is None:
        ok = proc.returncode == 0 and f"[normalize_pack] PASS {KEY} (" in proc.stdout
    else:
        ok = proc.returncode > 0 and error in proc.stderr and "[normalize_pack] PASS " not in proc.stdout
        require("fallback to Python" not in proc.stderr, proc.stderr)
    require(ok, f"{proc.args!r} exited {proc.returncode}\n{proc.stdout}\n{proc.stderr}")
    return [json.loads(line.removeprefix("CHROMA ")) for line in proc.stderr.splitlines()
            if line.startswith("CHROMA ")]


def check_event(events, engine, verdict="PASS"):
    require(len(events) == 1, f"Expected one final engine verdict, got {events}")
    event = events[0]
    require(event["engine"] == engine and event["verdict"] == verdict, event)
    worker, validator = event["worker_pid"], event["validator_pid"]
    require(worker > 0 and validator > 0 and worker != validator, event)
    if engine == "blood":
        # The 24 original cells plus three calibrated replacement frames.
        require(event["calls"] == {"flood": 27, "clean": 27} and not event.get("fallback"), event)
    else:
        require(event.get("fallback"), event)


def snapshot(root):
    # A failed attempt must leave even byte-identical prior outputs untouched.
    return {p.relative_to(root): (p.stat().st_ino, p.stat().st_mtime_ns, hashlib.sha256(p.read_bytes()).digest())
            for p in root.rglob("*") if p.is_file()}


def outputs(source, dist, qa):
    report = json.loads((qa / "qc-report.json").read_text())
    marker = f"[validate-companion-packs] PASS {KEY}@2026.12.25-v1: 24 frames,"
    require(report["verdict"] == "PASS" and not report["failures"] and report["frameCount"] == 24
            and report["validatorPassed"] and report["validatorOutput"].startswith(marker), report)
    files = [dist / name for name in ("atlas.png", "fallback.png", "atlas.json", "character.json")]
    files.extend([qa / "contact-sheet.png", qa / "qc-report.json"])
    files.extend(source / "raw_rgba" / f"{tag}.png" for tag in ("idle", "walk", "shy", "roll"))
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in files}


def single(root):
    return [TOOLS / "normalize_pack.py", "--char-dir", root / "input",
            "--dist-dir", root / "dist", "--qa-dir", root / "qa"]


def override_pack(root, engine):
    source = root / "input"
    stage(EXAMPLE, source)
    # The first roll frame uses the idle sheet produced earlier in this same run.
    calibration = source / "calibration.json"
    settings = json.loads(calibration.read_text())
    settings["frameSourceOverrides"]["roll:0"] = "raw_rgba/idle.png"
    calibration.write_text(json.dumps(settings))
    require(not (source / "raw_rgba/idle.png").exists(), "Unexpected pre-existing idle sheet")
    events = run(*single(root), "--engine", engine)
    if engine == "blood":
        check_event(events, "blood")
    return outputs(source, root / "dist", root / "qa")


def check(root):
    missing = root / "no-such-chroma-library"
    original = root / "original"
    stage(EXAMPLE, original / "input")
    cmd = single(original)
    forced = run(*cmd, "--engine", "python", missing=missing)
    require(not forced, forced)
    expected = outputs(original / "input", original / "dist", original / "qa")
    print("P1-CLI-01 PASS  forced Python without a native library, real Node QC", flush=True)

    previous = snapshot(original)
    run(*cmd, "--engine", "blood", missing=missing, error=missing.name)
    require(snapshot(original) == previous, "Missing library changed an existing character or pack")
    print("P1-CLI-02 PASS  forced Blood fails without touching prior files", flush=True)

    fallback = root / "fallback"
    stage(EXAMPLE, fallback / "input")
    check_event(run(*single(fallback), "--engine", "auto", missing=missing), "python")
    require(outputs(fallback / "input", fallback / "dist", fallback / "qa") == expected,
            "Python fallback produced different files")
    print("P1-CLI-03 PASS  auto retries the full character with Python, identical files", flush=True)

    run(*cmd, "--engine", "blood", "--skip-validator", error="--skip-validator")
    require(snapshot(original) == previous, "Rejected validator bypass changed prior files")
    print("P1-CLI-04 PASS  Blood rejects --skip-validator", flush=True)

    workspace = root / "batch"
    source = workspace / "characters" / KEY
    stage(EXAMPLE, source)
    other = source.with_name("unselected")
    stage(EXAMPLE, other)
    other_spec = json.loads((other / "spec.json").read_text())
    other_spec["characterId"] = other.name
    (other / "spec.json").write_text(json.dumps(other_spec))
    untouched = snapshot(other)
    check_event(run(TOOLS / "run_batch.py", "normalize", "--workspace", workspace,
                    "--character", KEY, "--engine", "blood"), "blood")
    require(snapshot(other) == untouched and not any((workspace / folder / KEY).with_name(other.name).exists()
                                                     for folder in ("dist", "qa")), "Unselected character compiled")
    require(outputs(source, workspace / "dist" / KEY, workspace / "qa" / KEY) == expected,
            "Native batch produced different files")
    print("P1-CLI-05 PASS  run_batch forwards Blood, 27 calls per kernel, identical files", flush=True)

    # This field survives Python QC but is rejected by the real Node pack validator.
    spec_path = original / "input/spec.json"
    spec = json.loads(spec_path.read_text())
    spec["baseFacing"] = "up"
    spec_path.write_text(json.dumps(spec))
    previous = snapshot(original)
    events = run(*cmd, "--engine", "auto", error="Invalid baseFacing: up")
    check_event(events, "blood", "FAIL")
    require(snapshot(original) == previous, "Node rejection changed the character, old pack or QA")
    print("P1-CLI-06 PASS  Node rejection stops auto without fallback or overwriting files", flush=True)

    spec_path = source / "spec.json"
    spec = json.loads(spec_path.read_text())
    spec["characterId"] = "different-character"
    spec_path.write_text(json.dumps(spec))
    previous = snapshot(workspace)
    events = run(TOOLS / "run_batch.py", "normalize", "--workspace", workspace,
                 "--character", KEY, "--engine", "auto", error="Batch asset key mismatch")
    require(all(e["engine"] != "python" and not e.get("fallback") for e in events), events)
    require(snapshot(workspace) == previous, "Asset mismatch changed prior batch files")
    print("P1-CLI-07 PASS  mismatched batch character rejected without fallback or writes", flush=True)

    reference = override_pack(root / "override-python", "python")
    require(reference["roll.png"] != expected["roll.png"], "Override did not affect the roll sheet")
    require(override_pack(root / "override-blood", "blood") == reference,
            "Blood did not use the current run's idle sheet for the roll override")
    print("P1-CLI-08 PASS  both engines read the same newly generated idle sheet, identical files", flush=True)

    previous = root / "override-blood"
    calibration = previous / "input/calibration.json"
    settings = json.loads(calibration.read_text())
    settings.setdefault("stripScaleMultiplier", {})["idle"] = 0.03
    calibration.write_text(json.dumps(settings))
    untouched = snapshot(previous)
    events = run(*single(previous), "--engine", "auto", error="solidPixels")
    require(len(events) == 1 and events[0]["engine"] == "blood" and events[0]["verdict"] == "FAIL"
            and not events[0].get("fallback") and events[0]["validator_pid"] is None, events)
    require(snapshot(previous) == untouched, "Frame QC failure changed the previous pack")
    print("P1-CLI-09 PASS  frame QC stops before Node, without fallback or overwriting files", flush=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="folio-chroma-cli-") as scratch:
        check(Path(scratch))
