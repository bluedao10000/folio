"""Exercise default selection and worker crashes on real, temporary character packs."""
import hashlib
import json
import os
import signal
import subprocess
import sys
import tempfile
from pathlib import Path

from inputs import EXAMPLE, ROOT, stage
from p1_checks import KEY, check_event, outputs, require, single, snapshot

EXT = "dylib" if sys.platform == "darwin" else "so"
REAL = ROOT / ".local/companion-blood" / f"libchroma.{EXT}"

# The test library forwards all calls to the actual Blood build. Only the test
# worker's core limit and signal disposition change. Preserve its completed idle
# sheet outside the staging directory so its contents can be checked after exit.
FORWARDER = r"""
#include <dlfcn.h>
#include <glob.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <unistd.h>

#define MASK_ARGS const uint8_t *src, size_t n, uint8_t *dst, size_t m, uint64_t w, uint64_t h
typedef int32_t (*kernel)(MASK_ARGS);
static unsigned floods, cleans;

static void *symbol(const char *name) {
    static void *handle;
    if (!handle) {
        const char *lib = getenv("P2_REAL_LIBRARY");
        struct rlimit limit = {0, 0};
        if (!lib || setrlimit(RLIMIT_CORE, &limit) != 0) _Exit(71);
        handle = dlopen(lib, RTLD_NOW | RTLD_LOCAL);
        if (!handle) _Exit(72);
    }
    void *fn = dlsym(handle, name);
    if (!fn) _Exit(73);
    return fn;
}

int32_t blood_last_trap_code(void) {
    return ((int32_t (*)(void))symbol("blood_last_trap_code"))();
}

int32_t chroma_flood(MASK_ARGS) {
    int32_t ok = ((kernel)symbol("chroma_flood"))(src, n, dst, m, w, h);
    if (ok == 1) floods++;
    return ok;
}

int32_t chroma_clean(MASK_ARGS) {
    int32_t ok = ((kernel)symbol("chroma_clean"))(src, n, dst, m, w, h);
    if (ok == 1 && ++cleans == 6 && blood_last_trap_code() == 0 && access("worker.txt", F_OK) != 0) {
        glob_t sheets = {0};
        if (glob("tmp/*/raw_rgba/idle.png", 0, NULL, &sheets) || sheets.gl_pathc != 1 ||
            link(sheets.gl_pathv[0], "idle-before-crash.png")) _Exit(74);
        FILE *log = fopen("worker.txt", "wx");
        if (!log) _Exit(75);
        fprintf(log, "%ld %u %u\n", (long)getpid(), floods, cleans);
        if (fclose(log) || signal(SIGABRT, SIG_DFL) == SIG_ERR) _Exit(76);
        raise(SIGABRT);
        _Exit(77);
    }
    return ok;
}
"""


def check(root):
    require(REAL.is_file(), f"Build the production Blood library first: {REAL}")
    bridge = root / f"fail-after-idle.{EXT}"
    build = ["clang", "-std=c11", "-Wall", "-Werror", "-fPIC", "-x", "c", "-", "-o", str(bridge)]
    build += ["-dynamiclib"] if sys.platform == "darwin" else ["-shared", "-ldl"]
    subprocess.run(build, input=FORWARDER, text=True, check=True)
    missing = root / "nonexistent-library"
    expected = None

    def exercise(case, directory, engine=None, library=None, *, reject=False):
        scratch = root / case
        tmp = scratch / "tmp"
        tmp.mkdir(parents=True)
        if not reject:
            stage(EXAMPLE, directory / "input")
        before = snapshot(directory)
        env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1", TMPDIR=str(tmp))
        env.pop("FOLIO_CHROMA_LIB", None)
        if library:
            env["FOLIO_CHROMA_LIB"] = str(library)
        if library == bridge:
            env["P2_REAL_LIBRARY"] = str(REAL)
        argv = [sys.executable, "-B", *single(directory)]
        if engine:
            argv.extend(["--engine", engine])
        result = subprocess.run(argv, cwd=scratch, env=env, capture_output=True, text=True, timeout=120)
        log = result.stderr
        events = [json.loads(line.removeprefix("CHROMA ")) for line in log.splitlines()
                  if line.startswith("CHROMA ")]
        proof = dict(command=list(map(str, argv)), exit=result.returncode, events=events)
        require(not list(tmp.glob("folio-pack-*")), f"Leaked staging files in {case}")
        if library == bridge:
            pid, flood, clean = map(int, (scratch / "worker.txt").read_text().split())
            idle = hashlib.sha256((scratch / "idle-before-crash.png").read_bytes()).hexdigest()
            require(pid > 0 and flood == clean == 6 and idle == expected["idle.png"], log)
            require(f"worker exited {-signal.SIGABRT}" in log, log)
            proof.update(crashed_pid=pid, flood=flood, clean=clean, idle_sha256=idle, signal="SIGABRT")
        elif library == missing and engine != "python":
            require(missing.name in log, log)
        if reject:
            require(result.returncode > 0 and "[normalize_pack] PASS " not in result.stdout, log)
            require("fallback to Python" not in log and not events, log)
            require(snapshot(directory) == before, "Forced Blood failure changed a prior pack")
            print(case, "PASS", json.dumps(proof), flush=True)
            return

        require(result.returncode == 0 and f"[normalize_pack] PASS {KEY} (" in result.stdout, log)
        if engine == "python":
            require(not events and "fallback to Python" not in log, log)
        else:
            check_event(events, "python" if library else "blood")
            event = events[0]
            require(event["assetKey"] == KEY, event)
            if library:
                failed = event["failed_worker_pid"]
                require(failed > 0 and failed not in (event["worker_pid"], event["validator_pid"]), event)
                require(not event["calls"], event)
                if library == bridge:
                    require(failed == pid and event["failed_worker_returncode"] == -signal.SIGABRT, event)
                else:
                    require(event["failed_worker_returncode"] > 0 and missing.name in event["fallback"], event)
        files = outputs(directory / "input", directory / "dist", directory / "qa")
        require(len(files) == 10 and (expected is None or files == expected), "Pack or Node QC changed")
        proof.update(checked_files=len(files), atlas_sha256=files["atlas.png"], qc_sha256=files["qc-report.json"])
        print(case, "PASS", json.dumps(proof), flush=True)
        return files

    expected = exercise("P2-CLI-01", root / "python", engine="python", library=missing)
    current = root / "default"
    exercise("P2-CLI-02", current)
    exercise("P2-CLI-03", root / "auto-missing", library=missing)
    exercise("P2-CLI-04", current, engine="blood", library=missing, reject=True)
    exercise("P2-CLI-05", root / "auto-crash", library=bridge)
    exercise("P2-CLI-06", current, engine="blood", library=bridge, reject=True)

    # The fallback must end at the character boundary. The forwarder aborts
    # once per working directory and passes through the next character.
    batch = root / "batch"
    tmp = batch / "tmp"
    tmp.mkdir(parents=True)
    keys = (KEY, KEY + "-next")
    for key in keys:
        source = batch / "characters" / key
        stage(EXAMPLE, source)
        spec = source / "spec.json"
        config = json.loads(spec.read_text())
        config["characterId"] = source.name
        spec.write_text(json.dumps(config))
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1", TMPDIR=str(tmp),
               FOLIO_CHROMA_LIB=str(bridge), P2_REAL_LIBRARY=str(REAL))
    cmd = [sys.executable, "-B", ROOT / "tools/companion-pipeline/run_batch.py",
           "normalize", "--workspace", batch]
    result = subprocess.run(cmd, cwd=batch, env=env, capture_output=True, text=True, timeout=120)
    require(result.returncode == 0 and "passed=2, failed=0, skipped=0" in result.stdout, result.stderr)
    events = [json.loads(line.removeprefix("CHROMA ")) for line in result.stderr.splitlines()
              if line.startswith("CHROMA ")]
    require([e["assetKey"] for e in events] == list(keys), events)
    check_event(events[:1], "python")
    check_event(events[1:], "blood")
    require(events[0]["failed_worker_returncode"] == -signal.SIGABRT, events)
    require(outputs(batch / "characters" / KEY, batch / "dist" / KEY, batch / "qa" / KEY) == expected,
            "The recovered batch character differs from Python")
    report = json.loads((batch / "qa" / keys[1] / "qc-report.json").read_text())
    require(report["validatorPassed"] and report["atlasSha256"] == expected["atlas.png"]
            and report["validatorOutput"].startswith(f"[validate-companion-packs] PASS {keys[1]}@"), report)
    print("P2-CLI-07 PASS", json.dumps(events), flush=True)

    previous = snapshot(current)
    result = subprocess.run([sys.executable, "-B", *single(current), "--skip-validator"],
                            capture_output=True, text=True, timeout=120)
    require(result.returncode == 2 and "--skip-validator requires --engine python" in result.stderr,
            result.stderr)
    require(previous == snapshot(current), "Default validator bypass modified the previous pack")
    print("P2-CLI-08 PASS default mode rejects --skip-validator", flush=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="folio-chroma-p2-") as scratch:
        check(Path(scratch).resolve())
