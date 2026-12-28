"""Private single-character worker. Only the coordinator can install its output."""

import json
import sys
from pathlib import Path

from normalize_pack import build_character
from pack_cli import NATIVE_ERROR


def run(engine: str, source: Path, stage: Path) -> int:
    from blood_chroma import Blood, BloodError

    try:
        masks = Blood() if engine == "blood" else None
        report = build_character(source, stage / "dist", stage / "qa",
                                 masks=masks, clean_dir=stage / "raw_rgba")
    except BloodError as exc:
        print(exc, file=sys.stderr)
        return NATIVE_ERROR
    print(json.dumps({"report": report, "calls": masks.calls if masks else {}}))
    return 0


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])))
