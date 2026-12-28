"""Private adapter for the experiment. Never imported by the normalizer."""
import sys
from pathlib import Path
from time import perf_counter

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/companion-pipeline"))
import normalize_pack as pack
from blood_chroma import Blood


class Compare:
    """Run both implementations on identical inputs, outside the pack benchmark."""
    def __init__(self, library):
        self.native = Blood(library)
        self.reference = {"flood": pack.perimeter_flood, "clean": pack.remove_tiny_components}
        self.stats = {name: dict(calls=0, pixels=0, different=0, python_s=0., blood_s=0.)
                      for name in self.reference}

    def apply(self, name, mask):
        stat = self.stats[name]
        start = perf_counter()
        expected = self.reference[name](mask)
        split = perf_counter()
        actual = self.native.apply(name, mask)
        end = perf_counter()
        stat["python_s"] += split - start
        stat["blood_s"] += end - split
        stat["calls"] += 1
        stat["pixels"] += mask.size
        unequal = expected.view(np.uint8) != actual.view(np.uint8)
        if unequal.any():
            stat["different"] += int(unequal.sum())
            y, x = np.argwhere(unequal)[0]
            raise ValueError(f"{name} #{stat['calls']}: {stat['different']} differing pixels, "
                             f"first at x={x}, y={y}")
        return expected

    def flood(self, mask):
        return self.apply("flood", mask)

    def clean(self, mask):
        return self.apply("clean", mask)
