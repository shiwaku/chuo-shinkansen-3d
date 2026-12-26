"""Build the compact 125 m grid using the highest native DEM available at each node."""
import argparse
import base64
import json
import math
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
from pmtiles.reader import deserialize_directory, find_tile, zxy_to_tileid

from archives import Elevation

DATA = Path(__file__).resolve().parents[1] / "data"
STEP = 125
WIDTH, HEIGHT = 296000 // STEP + 1, 124000 // STEP + 1


class GridDEM(Elevation):
    @lru_cache(maxsize=40)
    def directory(self, regional, offset, length):
        reader = self.regional if regional else self.planet
        return deserialize_directory(reader.get_bytes(offset, length))

    @lru_cache(maxsize=24)
    def tile(self, z, x, y):
        key = zxy_to_tileid(z, x, y)
        reader = self.regional if z > 12 else self.planet
        header = reader.header()
        offset, length = header["root_offset"], header["root_length"]
        for _ in range(4):
            entry = find_tile(self.directory(z > 12, offset, length), key)
            if not entry:
                return None
            if entry.run_length:
                return reader.get_bytes(header["tile_data_offset"] + entry.offset, entry.length)
            offset = header["leaf_directory_offset"] + entry.offset
            length = entry.length


def initialize(folder):
    global dem, columns
    dem = GridDEM(folder)
    columns = {}
    for i, x in enumerate(np.linspace(-148, 148, WIDTH)):
        u = (138.31 + x/90.87 + 180) / 360 * 2**dem.maximum
        columns.setdefault(int(u), []).append((i, u))


def strip(rows):
    output = np.zeros((len(rows), WIDTH), dtype="<i2")
    counts = Counter()
    for tx, cols in columns.items():
        for j, (_, v) in enumerate(rows):
            for z in range(dem.maximum, -1, -1):
                scale = 2**(dem.maximum - z)
                image = dem.image(z, tx // scale, int(v / scale))
                if image:
                    break
            if image is None:
                raise ValueError("Missing DEM")
            counts[z] += len(cols)
            y = int(v/scale*512) % 512
            for i, u in cols:
                r, g, b = image.getpixel((int(u/scale*512) % 512, y))
                output[j,i] = round(r*256 + g + b/256 - 32768)
    return rows[0][0], output, counts


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    maximum = Elevation(args.folder).maximum
    groups = {}
    for j, y in enumerate(np.linspace(-62,62,HEIGHT)):
        lat = math.radians(35.37 - y/110.95)
        v = (1 - math.asinh(math.tan(lat))/math.pi) / 2 * 2**maximum
        groups.setdefault(int(v), []).append((j,v))
    output = np.zeros((HEIGHT,WIDTH), dtype="<i2")
    totals = Counter()
    with ProcessPoolExecutor(args.workers, initializer=initialize, initargs=(args.folder,)) as pool:
        for k, (start, values, counts) in enumerate(pool.map(strip, groups.values())):
            output[start:start+len(values)] = values
            totals.update(counts)
            if k % 25 == 0:
                print(k, len(groups), totals, flush=True)
    print(totals, output.min(), output.max(), flush=True)
    assert sum(totals.values()) == WIDTH * HEIGHT
    terrain = dict(width=WIDTH, height=HEIGHT, spacing_m=STEP, zoom_counts=dict(totals),
                   attribution="Mapterhorn Terrain https://mapterhorn.com/attribution/ — "
                   "国土地理院 基盤地図情報（数値標高モデル）を加工",
                   relief=base64.b64encode(output.tobytes()).decode("ascii"))
    path = DATA / "terrain.json"
    text = json.dumps(terrain, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text+"\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
