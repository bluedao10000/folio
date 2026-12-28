"""Companion pack orchestration. Keep the isolated path free of image libraries."""

from __future__ import annotations

import argparse
import json
import shutil
import signal
import subprocess
import sys
import tempfile
from contextlib import ExitStack
from pathlib import Path

HERE = Path(__file__).resolve().parent
VALIDATOR_SCRIPT = HERE.parents[1] / "apps/web/scripts/validate-companion-packs.mjs"
NATIVE_ERROR = 3
NATIVE_CRASHES = {signal.SIGABRT, signal.SIGSEGV, signal.SIGILL, signal.SIGFPE}
if hasattr(signal, "SIGBUS"):
    NATIVE_CRASHES.add(signal.SIGBUS)


def finish_report(report: dict, dist: Path, qa: Path, run_validator: bool) -> int | None:
    pid = None
    if run_validator:
        cmd = ["node", str(VALIDATOR_SCRIPT), "--only", str(dist)]
        with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as proc:
            stdout, stderr = proc.communicate()
        pid = proc.pid
        marker = f"[validate-companion-packs] PASS {report['assetKey']}@{report['assetVersion']}:"
        report["validatorOutput"] = (stdout + stderr).strip()
        report["validatorPassed"] = proc.returncode == 0 and stdout.startswith(marker)
        if not report["validatorPassed"]:
            report["verdict"] = "FAIL"
            report["failures"].append(f"validate-companion-packs failed: {report['validatorOutput']}")
    (qa / "qc-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return pid


def install_outputs(stage: Path, char_dir: Path, dist: Path, qa: Path) -> None:
    """Stage replacements on the destination volumes, preserving unrelated repair files."""
    outputs = [(stage / "raw_rgba", char_dir / "raw_rgba"), (stage / "dist", dist), (stage / "qa", qa)]
    with ExitStack() as scratch, ExitStack() as rollback:
        replacements = {}
        qc = qa / "qc-report.json"
        for source, target in outputs:
            target.mkdir(parents=True, exist_ok=True)
            local = Path(scratch.enter_context(tempfile.TemporaryDirectory(dir=target)))
            (local / "previous").mkdir()
            for src in source.iterdir():
                new, dest, old = local / src.name, target / src.name, local / "previous" / src.name
                if dest.is_symlink():
                    raise ValueError(f"Refusing to replace a symlink: {dest}")
                shutil.copy2(src, new)
                if dest.exists():
                    shutil.copy2(dest, old)
                if dest in replacements:
                    raise ValueError(f"Conflicting output files: {dest}")
                replacements[dest] = (new, old)

        # Invalidate the previous PASS before replacing any files. On an I/O
        # error restore the files in reverse order and the previous verdict last.
        report, backup = replacements.pop(qc)
        pending = report.with_name("pending.json")
        pending.write_text('{"verdict":"PENDING"}\n', encoding="utf-8")
        for dest, (new, old) in [(qc, (pending, backup)), *replacements.items()]:
            new.replace(dest)
            if old.exists():
                rollback.callback(old.replace, dest)
            else:
                rollback.callback(dest.replace, new)
        report.replace(qc)
        rollback.pop_all()


def isolated_pack(char_dir: Path, dist: Path, qa: Path, engine: str) -> dict:
    fallback = None
    attempt = "blood"
    while True:
        with tempfile.TemporaryDirectory(prefix="folio-pack-") as tmp:
            stage = Path(tmp)
            cmd = [sys.executable, "-B", str(HERE / "pack_worker.py"), attempt, str(char_dir), tmp]
            with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as worker:
                stdout, stderr = worker.communicate()
            if worker.returncode:
                reason = f"worker exited {worker.returncode}"
                crashed = -worker.returncode in NATIVE_CRASHES
                if crashed:
                    reason += f" ({signal.Signals(-worker.returncode).name})"
                if stderr.strip():
                    reason += f": {stderr.strip()}"
                native_failure = worker.returncode == NATIVE_ERROR or crashed
                if engine == "auto" and attempt == "blood" and native_failure:
                    fallback = dict(fallback=reason, failed_worker_pid=worker.pid,
                                    failed_worker_returncode=worker.returncode)
                    attempt = "python"
                    print(f"[normalize_pack] Blood fallback to Python for {char_dir}: {reason}", file=sys.stderr)
                    continue
                raise RuntimeError(f"{attempt} worker failed: {reason}")

            result = json.loads(stdout)
            report = result["report"]
            # Only a completed worker may start validation. No image buffers survive here.
            node_pid = None
            if report["verdict"] == "PASS" and not report["failures"]:
                node_pid = finish_report(report, stage / "dist", stage / "qa", True)
                if report["validatorPassed"]:
                    install_outputs(stage, char_dir, dist, qa)
            event = dict(engine=attempt, assetKey=report["assetKey"], verdict=report["verdict"],
                         worker_pid=worker.pid, validator_pid=node_pid, calls=result["calls"])
            if fallback:
                event.update(fallback)
            print("CHROMA " + json.dumps(event), file=sys.stderr)
            return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Normalize raw sprite sheets into validated Folio companion packs.")
    parser.add_argument("--char-dir", default="", help="Single character workspace dir containing spec.json & raw_chroma/")
    parser.add_argument("--dist-dir", default="", help="Output pack dir for --char-dir")
    parser.add_argument("--qa-dir", default="", help="Output QA dir for --char-dir")
    parser.add_argument("--workspace", default=".local/companion-batch", help="Batch workspace root (used when --char-dir is omitted)")
    parser.add_argument("--character", action="append", default=[], help="Restrict batch normalization to <work>/<char>")
    parser.add_argument("--character-file", default="", help="Optional newline-delimited list of <work>/<char> keys")
    parser.add_argument("--skip-validator", action="store_true", help="Skip calling Node validate-companion-packs.mjs")
    parser.add_argument("--engine", choices=("auto", "python", "blood"), default="auto",
                        help="Default auto tries Blood, then rebuilds the entire character with Python "
                             "on native failure. Specify python or blood to force one engine.")
    args = parser.parse_args()
    if args.skip_validator and args.engine != "python":
        parser.error("--skip-validator requires --engine python")

    def normalize(cdir: Path, ddir: Path, qdir: Path) -> dict:
        if args.engine == "python":
            from normalize_pack import compile_character

            return compile_character(cdir, ddir, qdir, run_validator=not args.skip_validator)
        return isolated_pack(cdir, ddir, qdir, args.engine)

    if args.char_dir:
        cdir = Path(args.char_dir).resolve()
        ddir = Path(args.dist_dir).resolve() if args.dist_dir else (cdir / "dist")
        qdir = Path(args.qa_dir).resolve() if args.qa_dir else (cdir / "qa")
        try:
            report = normalize(cdir, ddir, qdir)
        except Exception as exc:
            print(f"[normalize_pack] ERROR {cdir}: {exc}", file=sys.stderr)
            return 1
        print(f"[normalize_pack] {report['verdict']} {report['assetKey']} ({report['frameCount']}f, {report['atlasBytes']//1024} KB)")
        if report["verdict"] != "PASS":
            for msg in report["failures"]:
                print(f"  - {msg}", file=sys.stderr)
            return 1
        return 0

    ws = Path(args.workspace).resolve()
    chars_root = ws / "characters"
    if not chars_root.exists():
        print(f"[normalize_pack] No characters directory found at {chars_root}", file=sys.stderr)
        return 2

    only: set[str] | None = set(args.character) if args.character else None
    if args.character_file:
        from_file = {l.strip() for l in Path(args.character_file).read_text(encoding="utf-8").splitlines() if l.strip()}
        only = (only | from_file) if only else from_file
    passed = 0
    failed = 0
    skipped = 0

    for spec_path in sorted(chars_root.glob("*/*/spec.json")):
        cdir = spec_path.parent
        char_id = cdir.name
        work_id = cdir.parent.name
        key = f"{work_id}/{char_id}"
        if only and key not in only:
            continue
        raw_dir = cdir / "raw_chroma"
        if not raw_dir.exists() or not any(raw_dir.iterdir()):
            skipped += 1
            continue
        ddir = ws / "dist" / work_id / char_id
        qdir = ws / "qa" / work_id / char_id
        try:
            spec = json.loads(spec_path.read_text(encoding="utf-8"))
            spec_key = f"{spec['workId']}/{spec['characterId']}"
            if spec_key != key:
                raise ValueError(f"Batch asset key mismatch: expected {key}, got {spec_key}")
            report = normalize(cdir, ddir, qdir)
            if report["verdict"] == "PASS":
                passed += 1
                print(f"[normalize_pack] PASS {key} ({report['frameCount']}f, {report['atlasBytes']//1024} KB)")
            else:
                failed += 1
                print(f"[normalize_pack] FAIL {key}: {report['failures']}", file=sys.stderr)
        except Exception as exc:
            failed += 1
            print(f"[normalize_pack] ERROR {key}: {exc}", file=sys.stderr)

    print(f"[normalize_pack] summary: passed={passed}, failed={failed}, skipped={skipped}")
    return 0 if failed == 0 else 1
