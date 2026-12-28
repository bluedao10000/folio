"""Check mask equivalence separately so Python loops do not skew the timed runs."""
import argparse
import json
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from inputs import command, sources, stage
from kernels import Compare


def edge_cases(library):
    rng = np.random.default_rng(2031)
    compare = Compare(library)
    masks = [np.eye(n, dtype=bool) for n in (24, 25)]
    for n in (12999, 13000, 13499, 13500):
        mask = np.ones((1, n + 53), dtype=bool)
        mask[0, [25, 52]] = False
        masks.append(mask)
    for h, w in ((1, 1), (1, 37), (31, 1), (2, 2), (19, 29), (80, 103)):
        for p in (0, .01, .25, .5, .8, 1):
            masks.append(rng.random((h, w)) < p)
    for mask in masks:
        for name in compare.stats:
            compare.apply(name, mask)
    return compare.stats


def check(item):
    key, source = item
    with tempfile.TemporaryDirectory() as scratch:
        directory = Path(scratch)
        stage(source, directory / "input")
        result = subprocess.check_output(command("verify", args.library.resolve(), directory))
        return key, json.loads(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("library", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--local", action="store_true")
    parser.add_argument("--jobs", type=int, default=1)
    args = parser.parse_args()
    inputs = sources(args.local)
    results = {}
    edges = edge_cases(args.library.resolve())
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        for key, result in pool.map(check, inputs.items()):
            results[key] = result
            print(len(results), "/", len(inputs), key, result["clean"]["calls"], flush=True)
    summary = {k: {field: sum(r[k][field] for r in results.values()) for field in stat}
               for k, stat in edges.items()}
    report = dict(edge_cases=edges, jobs=args.jobs, totals=summary, inputs=results)
    with args.output.open("x") as f:
        json.dump(report, f, indent=2)
    print(summary)
