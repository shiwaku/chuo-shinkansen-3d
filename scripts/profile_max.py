"""Resample only ground elevations. Station coordinates and track heights are unchanged."""
import argparse
import json
from collections import Counter
from pathlib import Path

from archives import Elevation

DATA = Path(__file__).resolve().parents[1] / "data"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, help="Directory containing the Japanese Mapterhorn archives")
    parser.add_argument("--local", action="store_true", help="process local.json as well")
    args = parser.parse_args()
    dem = Elevation(args.folder)
    for name in (["model", "local"] if args.local else ["model"]):
        path = DATA / f"{name}.json"
        model = json.loads(path.read_text(encoding="utf-8"))
        save_profile(dem, path, model)


def save_profile(dem, path, model):
    levels = []
    for p in model["route"]:
        p[4], zoom = dem.sample(p[1], p[2])
        levels.append(zoom)
    model["ground_zoom"] = levels
    model["attribution"] = (
        "Mapterhorn Terrain https://mapterhorn.com/attribution/ — "
        "国土地理院 基盤地図情報（数値標高モデル）を加工"
    )
    text = json.dumps(model, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8", newline="\n")
    print(path.name, Counter(levels), flush=True)


if __name__ == "__main__":
    main()
