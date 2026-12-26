"""Build repository data without importing the traced line or the original diagram."""
import argparse
from pathlib import Path
from archives import Elevation
from profile_max import save_profile

import numpy as np

DATA = Path(__file__).resolve().parents[1] / "data"
# Approximate station locations and distances from the six supplied point records.
STATIONS = [
    ("品川", 0, 139.7397, 35.6285),
    ("神奈川県", 38, 139.3437, 35.593),
    ("山梨県", 110, 138.569, 35.602),
    ("長野県", 177.5, 137.858, 35.526),
    ("岐阜県", 219.5, 137.455, 35.502),
    ("名古屋", 285.6, 136.882, 35.171),
]
# Sparse, rounded reference heights (km, m). Intermediate values are illustrative.
PROFILE = [(0, -40), (15, -40), (38, 115), (75, 430), (110, 270),
           (148, 1195), (153, 1160), (177.5, 425), (194, 890),
           (219.5, 325), (240, 240), (263, 20), (285.6, -25)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, help="Directory with Japanese Mapterhorn PMTiles")
    args = parser.parse_args()
    DATA.mkdir(exist_ok=True)
    names, distances, lngs, lats = zip(*STATIONS)
    km = np.unique(np.r_[np.arange(0, distances[-1], 0.2).round(1), distances])
    lon = np.interp(km, distances, lngs).round(6)
    lat = np.interp(km, distances, lats).round(6)
    rail = np.interp(km, *zip(*PROFILE)).round().astype(int)
    route = [list(point) + [0] for point in zip(km.tolist(), lon.tolist(), lat.tolist(), rail.tolist())]
    model = dict(kind="schematic", route=route, stops=list(zip(names, distances)))
    save_profile(Elevation(args.folder), DATA / "model.json", model)


if __name__ == "__main__":
    main()
