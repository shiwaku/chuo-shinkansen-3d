"""Build the optional 24 km south extension for the Tokaido comparison."""
import argparse
import base64
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
import json
import math
from pathlib import Path

import numpy as np

from archives import Elevation
from terrain_max import DATA, HEIGHT, STEP, WIDTH, initialize, strip

ROWS = 24000 // STEP


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    old = json.loads((DATA / "terrain.json").read_text(encoding="utf-8"))
    if (old["width"], old["height"], old["spacing_m"]) != (WIDTH, HEIGHT, STEP):
        raise ValueError("Overview and extension must have the same column spacing")
    south = np.frombuffer(base64.b64decode(old["relief"]), dtype="<i2")[-WIDTH:]
    maximum = Elevation(args.folder).maximum
    groups = {}
    # Include the last existing row as an independent seam check.
    for j in range(ROWS + 1):
        lat = math.radians(35.37 - (62 + j * STEP / 1000) / 110.95)
        v = (1 - math.asinh(math.tan(lat)) / math.pi) / 2 * 2**maximum
        groups.setdefault(int(v) if j else -1, []).append((j, v))
    raw = np.zeros((ROWS + 1, WIDTH), dtype="<i2")
    totals = Counter()
    with ProcessPoolExecutor(args.workers, initializer=initialize, initargs=(args.folder,)) as pool:
        for i, (start, values, counts) in enumerate(pool.map(strip, groups.values())):
            raw[start:start + len(values)] = values
            if start > 0:
                totals.update(counts)
            if i % 10 == 0:
                print(i, len(groups), flush=True)
    if not np.array_equal(raw[0], south):
        raise ValueError("Southern edge of terrain.json differs from the current archive")
    data = raw[1:].flatten()
    # The Pacific occupies much of the strip. Leave long runs of zero
    # elevations implicit, retaining the original signed values elsewhere.
    cells = np.flatnonzero(data)
    spans = []
    for block in np.split(cells, np.flatnonzero(np.diff(cells) > 32) + 1):
        start, end = int(block[0]), int(block[-1]) + 1
        spans.append([start, base64.b64encode(data[start:end].tobytes()).decode("ascii")])
    assert sum(totals.values()) == WIDTH * ROWS
    result = dict(width=WIDTH, height=ROWS, spacing_m=STEP, zoom_counts=dict(totals),
                  attribution=old["attribution"], spans=spans)
    path = DATA / "terrain-south.json"
    path.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
                    encoding="utf-8", newline="\n")
    print(path.name, len(spans), totals, path.stat().st_size, flush=True)


if __name__ == "__main__":
    main()
