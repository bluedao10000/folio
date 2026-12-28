"""Measured coordinator. Keep all NumPy, Pillow and Blood imports in the pack process."""
import json
import resource
import subprocess
import sys
from pathlib import Path

from inputs import ROOT, command

VALIDATOR = ROOT / "apps/web/scripts/validate-companion-packs.mjs"


def validate_after_exit(directory):
    pending = directory / "pending"
    draft = pending / "qc-report.json"
    report = json.loads(draft.read_text())
    if report["verdict"] != "PASS" or report["failures"] or report["validatorOutput"]:
        raise ValueError("Expected passed Python QC and no prior Node check")
    # Require a real, matching Node PASS even when re-running an older checkout.
    cmd = ["node", str(VALIDATOR), "--only", str(directory / "dist")]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as proc:
        stdout, stderr = proc.communicate()
    output = (stdout + stderr).strip()
    marker = f"[validate-companion-packs] PASS {report['assetKey']}@{report['assetVersion']}:"
    if proc.returncode or not stdout.startswith(marker):
        raise RuntimeError(f"Node validation failed ({proc.returncode}): {output}")
    report.update(validatorPassed=True, validatorOutput=output)
    draft.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    pending.rename(directory / "qa")
    return proc.pid


def run(group, library, directory):
    if group not in {"A", "B", "C"}:
        raise ValueError(group)
    cmd = command("blood" if group == "C" else "python", library, directory)
    if group != "A":
        cmd.append("--defer-node")
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True) as worker:
        output, _ = worker.communicate()
    if worker.returncode:
        raise RuntimeError(f"pack worker exited {worker.returncode}")
    result = json.loads(output)
    result["worker_pid"] = worker.pid
    if group != "A":
        result["node_pid"] = validate_after_exit(directory)
    result["coordinator_peak_bytes"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return result


if __name__ == "__main__":
    print(json.dumps(run(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]))))
