"""One clean process per pack, or a separate mask verification run."""
import json
import resource
import sys
from pathlib import Path
from time import perf_counter

from kernels import Blood, Compare, pack


def run(mode, library, directory, *, deferred=False):
    source = directory / "input"
    if mode == "verify":
        compare = Compare(library)
        spec = json.loads((source / "spec.json").read_text())
        calibration = source / "calibration.json"
        cal = json.loads(calibration.read_text()) if calibration.exists() else {}
        for action in spec["actions"]:
            pack.extract_sheet(source, action, cal, masks=compare)
        if not compare.stats["clean"]["calls"]:
            raise ValueError("No foreground masks checked")
        return compare.stats

    native = None
    if mode == "blood":
        native = Blood(library)
    elif mode != "python":
        raise ValueError(mode)
    if not pack.VALIDATOR_SCRIPT.is_file():
        raise FileNotFoundError(pack.VALIDATOR_SCRIPT)
    start = perf_counter()
    # Keep an unvalidated report outside qa even in the private scratch tree.
    qa = directory / ("pending" if deferred else "qa")
    report = pack.compile_character(source, directory / "dist", qa, not deferred, masks=native)
    elapsed = perf_counter() - start
    checked = report["validatorPassed"] and "PASS " in report["validatorOutput"]
    if report["verdict"] != "PASS" or (not deferred and not checked):
        raise ValueError((report["assetKey"], report["failures"], report["validatorOutput"]))
    result = dict(compile_s=elapsed, frames=report["frameCount"],
                  self_peak_bytes=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
    if mode == "blood":
        result["calls"] = native.calls
        if not native.calls["flood"] or native.calls["clean"] != native.calls["flood"]:
            raise ValueError(f"Unexpected kernel counts {native.calls}")
    return result


if __name__ == "__main__":
    print(json.dumps(run(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]),
                         deferred=sys.argv[4:] == ["--defer-node"])))
