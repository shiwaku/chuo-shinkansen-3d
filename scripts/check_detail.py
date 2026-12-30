"""Exercise the detail grid and GLB exporter with a local Mapterhorn archive."""
import argparse
import json
from math import asinh, floor, pi, radians, tan
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from archives import Elevation

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = (144.6, 285.6, 0, 177.5, 270.8)


def fixture(data, point, directory):
    km, lng, lat, _, _ = point
    cx = floor((lng + 180) / 360 * 2**16)
    cy = floor((1 - asinh(tan(radians(lat))) / pi) / 2 * 2**16)
    tiles = []
    for y in range(cy - 1, cy + 2):
        for x in range(cx - 1, cx + 2):
            for z in range(16, -1, -1):
                tx, ty = x >> (16 - z), y >> (16 - z)
                image = data.image(z, tx, ty)
                if image is not None:
                    name = f"{z}-{tx}-{ty}.rgba"
                    path = directory / name
                    if not path.exists():
                        path.write_bytes(image.convert("RGBA").tobytes())
                    tiles.append({"level": z, "file": name})
                    break
            else:
                raise ValueError(f"Missing DEM at {x}, {y}")
    expected, level = data.sample(lng, lat)
    return dict(x=cx, y=cy, km=km, tiles=tiles, ground=expected, level=level)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("terrain", type=Path, help="Directory containing regional and planet PMTiles")
    parser.add_argument("--save-examples", type=Path, metavar="DIR",
                        help="Write the two unexaggerated 144.6 km GLBs to a directory")
    args = parser.parse_args()
    data = Elevation(args.terrain)
    model = json.loads((ROOT / "data/model.json").read_text(encoding="utf-8"))
    points = {p[0]: p for p in model["route"]}
    with TemporaryDirectory(prefix="chuo-detail-") as temp:
        directory = Path(temp)
        records = [fixture(data, points[km], directory) for km in SAMPLES]
        (directory / "samples.json").write_text(json.dumps(records), encoding="utf-8")
        command = ["node", "tests/detail.mjs", temp]
        if args.save_examples:
            args.save_examples.mkdir(parents=True, exist_ok=True)
            command.append(str(args.save_examples.resolve()))
        subprocess.run(command, cwd=ROOT / "viewer", check=True)


if __name__ == "__main__":
    main()
