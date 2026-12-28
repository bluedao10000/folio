"""Stage only inputs. normalize_pack writes raw_rgba/ next to the original sheets."""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "examples/chat-companion/art"
LOCAL = ROOT / ".local/companion-batch/characters"
WORKER = Path(__file__).with_name("worker.py").resolve()


def sources(local):
    result = {"example": EXAMPLE}
    if local:
        if not LOCAL.is_dir():
            raise FileNotFoundError(LOCAL)
        for path in sorted(LOCAL.glob("*/*/spec.json")):
            if any(p.suffix.lower() in {".png", ".jpg", ".jpeg"}
                   for p in (path.parent / "raw_chroma").iterdir()):
                result[path.parent.relative_to(LOCAL).as_posix()] = path.parent
        if len(result) == 1:
            raise ValueError("No local chroma sheets")
    return result


def stage(source, dest):
    dest.mkdir(parents=True)
    if source == EXAMPLE:
        sys.path.insert(0, str(ROOT / "tools/companion-pipeline"))
        from sync_catalog import default_action_specs
        spec = dict(workId="apothecary-diaries-s3-2026", characterId="maomao",
                    assetVersion="2026.12.25-v1", actions=default_action_specs("full"))
        (dest / "spec.json").write_text(json.dumps(spec))
        shutil.copytree(source / "source", dest / "raw_chroma")
        shutil.copytree(source / "source", dest / "art/source")
    else:
        shutil.copyfile(source / "spec.json", dest / "spec.json")
        shutil.copytree(source / "raw_chroma", dest / "raw_chroma",
                        ignore=shutil.ignore_patterns(".*", "*.json"))
    calibration = source / "calibration.json"
    if calibration.is_file():
        shutil.copyfile(calibration, dest / "calibration.json")
        if source != EXAMPLE:
            for item in json.loads(calibration.read_text()).get("frameSourceOverrides", {}).values():
                rel = Path(item["path"] if isinstance(item, dict) else item)
                if rel.is_absolute() or ".." in rel.parts:
                    raise ValueError("Calibration must use local relative paths")
                (dest / rel).parent.mkdir(exist_ok=True, parents=True)
                shutil.copyfile(source / rel, dest / rel)


def command(mode, library, directory):
    return [sys.executable, "-B", str(WORKER), mode, str(library), str(directory)]
