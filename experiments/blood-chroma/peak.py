"""macOS sampler for a pack worker and its synchronous validation process."""

import ctypes as c
import errno
import json
import os
import subprocess
import tempfile
import time


_proc = c.CDLL("/usr/lib/libproc.dylib", use_errno=True)
_proc.proc_pidinfo.argtypes = [c.c_int, c.c_int, c.c_uint64, c.c_void_p, c.c_int]
_proc.proc_listchildpids.argtypes = [c.c_int, c.c_void_p, c.c_int]
_PROC_PIDTASKINFO = 4
_INTERVAL = 0.002


class _TaskInfo(c.Structure):
    # <sys/proc_info.h> struct proc_taskinfo, resident size in bytes.
    _fields_ = [
        ("virtual", c.c_uint64),
        ("resident", c.c_uint64),
        ("times", c.c_uint64 * 4),
        ("counters", c.c_int32 * 12),
    ]


def _sample(root, readings=None):
    stack = [root]
    info = _TaskInfo()
    children = (c.c_int * 16)()
    total = 0
    has_child = False
    while stack:
        pid = stack.pop()
        size = _proc.proc_pidinfo(pid, _PROC_PIDTASKINFO, 0, c.byref(info), c.sizeof(info))
        if size != c.sizeof(info):
            error = c.get_errno()
            if size == 0 and error in (0, errno.ESRCH, errno.ENOENT):
                continue  # The process exited between enumeration and sampling.
            raise OSError(error, f"proc_pidinfo({pid}) returned {size}: {os.strerror(error)}")
        total += info.resident
        if readings is not None and info.resident:
            readings[pid] = info.resident
        if pid != root and info.resident:
            has_child = True
        while True:
            count = _proc.proc_listchildpids(pid, children, c.sizeof(children))
            if count < len(children):
                break
            children = (c.c_int * (2 * len(children)))()
        if count < 0:
            error = c.get_errno()
            if error in (errno.ESRCH, errno.ENOENT):
                continue
            raise OSError(error, f"proc_listchildpids({pid}): {os.strerror(error)}")
        stack.extend(children[:count])
    return total, has_child


def measure_process(command: list[str], *, trace=None) -> tuple[dict, str, str]:
    """Record max(sum(RSS per sample)), including the worker's loaded library."""
    peak = samples = child_samples = 0
    # The worker may emit long diagnostics. Pipes can fill while we sample.
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        start = time.perf_counter()
        with subprocess.Popen(command, stdout=out, stderr=err) as worker:
            while worker.poll() is None:
                tick = time.perf_counter()
                readings = {} if trace is not None else None
                rss, has_child = _sample(worker.pid, readings)
                if rss:
                    if trace is not None:
                        trace.append((worker.pid, readings))
                    samples += 1
                    child_samples += int(has_child)
                    peak = max(peak, rss)
                time.sleep(max(0, _INTERVAL - (time.perf_counter() - tick)))
            wall = time.perf_counter() - start
        out.seek(0)
        err.seek(0)
        stdout = out.read().decode("utf-8", "replace")
        stderr = err.read().decode("utf-8", "replace")

    diagnostics = f"stdout={stdout!r}\nstderr={stderr!r}"
    if worker.returncode:
        raise RuntimeError(f"pack worker exited {worker.returncode}\n{diagnostics}")
    if not child_samples:
        raise RuntimeError(f"no validation child sampled in {samples} samples\n{diagnostics}")
    return dict(wall_s=wall, tree_peak_bytes=peak, samples=samples,
                child_samples=child_samples), stdout, stderr


def measure(command: list[str], *, trace=None) -> dict:
    metrics, stdout, stderr = measure_process(command, trace=trace)
    try:
        result = json.loads(stdout)
        if not isinstance(result, dict) or not isinstance(result.get("self_peak_bytes"), int):
            raise ValueError("expected worker JSON with self_peak_bytes")
    except ValueError as exc:
        raise RuntimeError(f"invalid pack worker output: {exc}\nstdout={stdout!r}\nstderr={stderr!r}") from exc
    return dict(result, **metrics)
