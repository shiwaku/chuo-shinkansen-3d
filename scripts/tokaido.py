"""Extract the Shinagawa–Nagoya segment from MLIT's N02-25 GeoJSON archive."""
import argparse
from collections import defaultdict, deque
from hashlib import sha256
import json
import math
from pathlib import Path
from zipfile import ZipFile

OUTPUT = Path(__file__).resolve().parents[1] / "data" / "tokaido.json"
STATIONS = "品川 新横浜 小田原 熱海 三島 新富士 静岡 掛川 浜松 豊橋 三河安城 名古屋".split()
NAME = "東海道新幹線"


def features(archive, layer):
    # The 2025 archive puts one feature per line. Skip other lines before
    # decoding JSON to avoid loading the national rail network into memory.
    with archive.open(f"N02-25_GML/UTF-8/N02-25_{layer}.geojson") as source:
        for line in source:
            if NAME.encode() not in line:
                continue
            feature = json.loads(line.strip().rstrip(b","))
            props = feature["properties"]
            if (props["N02_003"], props["N02_004"]) != (NAME, "東海旅客鉄道"):
                continue
            if feature["geometry"]["type"] != "LineString":
                raise ValueError("Unexpected N02 geometry")
            yield props, [tuple(p) for p in feature["geometry"]["coordinates"]]


def midpoint(line):
    # Station features are sections, not points. Split the section at half
    # of its length, retaining all other vertices in their original order.
    lengths = []
    for (x, y), (u, v) in zip(line, line[1:]):
        dx = (u - x) * math.cos(math.radians((v + y) / 2))
        lengths.append(math.hypot(dx, v - y))
    remaining = sum(lengths) / 2
    for i, length in enumerate(lengths):
        if length > 0 and remaining <= length:
            t = remaining / length
            point = tuple(round(a + (b - a) * t, 7) for a, b in zip(line[i], line[i + 1]))
            return line[:i + 1] + [point], [point] + line[i + 1:]
        remaining -= length
    raise ValueError("Empty station section")


def extract(archive):
    sections = {}
    for props, line in features(archive, "Station"):
        name = props["N02_005"]
        if name in STATIONS:
            sections[frozenset([line[0], line[-1]])] = name
    graph = defaultdict(list)
    markers = {}

    def connect(line):
        graph[line[0]].append(line)
        graph[line[-1]].append(line[::-1])

    for _, line in features(archive, "RailroadSection"):
        name = sections.get(frozenset([line[0], line[-1]]))
        if name:
            left, right = midpoint(line)
            markers[name] = left[-1]
            connect(left)
            connect(right)
        else:
            connect(line)
    if set(markers) != set(STATIONS):
        raise ValueError("Missing stations in N02")
    start, end = markers[STATIONS[0]], markers[STATIONS[-1]]
    # Match exact section endpoints in either direction. A missing segment
    # must fail the build rather than create a shortcut across a gap.
    pending = deque([start])
    previous = {start: None}
    while pending and end not in previous:
        for line in graph[pending.popleft()]:
            if line[-1] not in previous:
                previous[line[-1]] = line
                pending.append(line[-1])
    if end not in previous:
        raise ValueError("Disconnected line")
    parts = []
    cursor = end
    while cursor != start:
        part = previous[cursor]
        parts.append(part)
        cursor = part[0]
    coords = [start]
    for part in reversed(parts):
        if coords[-1] != part[0]:
            raise ValueError("Disconnected sections")
        for point in part[1:]:
            if point != coords[-1]:
                coords.append(point)
    stops = [[name, coords.index(markers[name])] for name in STATIONS]
    if any(a[1] >= b[1] for a, b in zip(stops, stops[1:])):
        raise ValueError("Unexpected station sequence")
    return coords, stops


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="N02-25_GML.zip")
    args = parser.parse_args()
    with ZipFile(args.archive) as archive:
        coordinates, stations = extract(archive)
    result = {
        "name": NAME,
        "source": "国土交通省「国土数値情報（鉄道データ）」2025年度版",
        "url": "https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html",
        "as_of": "2025-12-31",
        "license": "CC BY 4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "processing": "品川駅から名古屋駅までの鉄道区間を接続し、各駅の区間中点を挿入して両端の駅で切り出した。",
        "source_sha256": sha256(args.archive.read_bytes()).hexdigest(),
        "stations": stations,
        "coordinates": coordinates,
    }
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
                      encoding="utf-8", newline="\n")
    print(len(coordinates), "points,", len(stations), "stations,", OUTPUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
