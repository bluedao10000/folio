"""Blood mask kernels for the offline companion pack compiler."""

from __future__ import annotations

import ctypes
import os
import sys
from pathlib import Path

import numpy as np


class BloodError(RuntimeError):
    """The native backend could not load or complete a mask operation."""


def _library_path() -> Path:
    override = os.environ.get("FOLIO_CHROMA_LIB")
    if override:
        return Path(override)
    extension = "dylib" if sys.platform == "darwin" else "so"
    return Path(__file__).resolve().parents[2] / ".local" / "companion-blood" / f"libchroma.{extension}"


class Blood:
    def __init__(self, library: str | Path | None = None):
        path = Path(library) if library is not None else _library_path()
        try:
            self.lib = ctypes.CDLL(str(path.absolute()))
            self._kernels = {"flood": self.lib.chroma_flood, "clean": self.lib.chroma_clean}
            for fn in self._kernels.values():
                fn.argtypes = [
                    ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p, ctypes.c_size_t,
                    ctypes.c_uint64, ctypes.c_uint64,
                ]
                fn.restype = ctypes.c_int32
            self.lib.blood_last_trap_code.argtypes = []
            self.lib.blood_last_trap_code.restype = ctypes.c_int32
        except (OSError, AttributeError, ValueError) as exc:
            raise BloodError(f"Cannot load Blood chroma library {path}: {exc}") from exc
        self.calls = {"flood": 0, "clean": 0}

    def flood(self, mask: np.ndarray) -> np.ndarray:
        return self.apply("flood", mask)

    def clean(self, mask: np.ndarray) -> np.ndarray:
        return self.apply("clean", mask)

    def apply(self, name: str, mask: np.ndarray) -> np.ndarray:
        if mask.ndim != 2 or not 0 < mask.size <= 0xFFFFFFFF:
            raise BloodError(f"Invalid mask shape for {name}: {mask.shape}")
        height, width = mask.shape
        # Keep both buffers alive and disjoint through the FFI call.
        src = np.ascontiguousarray(mask, dtype=np.bool_).view(np.uint8)
        dst = np.empty((height, width), dtype=np.uint8)
        fn = self._kernels[name]
        try:
            ok = fn(src.ctypes.data, src.size, dst.ctypes.data, dst.size, width, height)
            trap = self.lib.blood_last_trap_code()
        except (OSError, ctypes.ArgumentError) as exc:
            raise BloodError(f"Blood {name} call failed: {exc}") from exc
        if ok != 1 or trap:
            raise BloodError(f"Blood {name} failed: {width}x{height}, return={ok}, trap={trap}")
        self.calls[name] += 1
        return dst.view(np.bool_)
