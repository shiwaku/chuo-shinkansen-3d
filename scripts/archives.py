"""Read local Mapterhorn Terrain and GSI Optimal BVMap PMTiles without copying archives."""
from functools import lru_cache
from io import BytesIO
from math import asinh, floor, pi, radians, tan
from pathlib import Path

from PIL import Image
from pmtiles.reader import MmapSource, Reader


def archive(path):
    with Path(path).open("rb") as f:
        return Reader(MmapSource(f))


class Elevation:
    def __init__(self, folder):
        self.regional = archive(Path(folder) / "6-56-25.pmtiles")
        self.planet = archive(Path(folder) / "planet-japan.pmtiles")
        self.maximum = self.regional.header()["max_zoom"]

    @lru_cache(maxsize=96)
    def tile(self, z, x, y):
        reader = self.regional if z > 12 else self.planet
        return reader.get(z, x, y)

    @lru_cache(maxsize=12)
    def image(self, z, x, y):
        tile = self.tile(z, x, y)
        if tile:
            with Image.open(BytesIO(tile)) as im:
                return im.convert("RGB")

    def sample(self, lon, lat):
        """Find the highest available tile and interpolate at pixel centres."""
        for z in range(self.maximum, -1, -1):
            u = (lon + 180) / 360 * 2**z
            v = (1 - asinh(tan(radians(lat))) / pi) / 2 * 2**z
            x, y = floor(u), floor(v)
            image = self.image(z, x, y)
            if image is None:
                continue
            px, py = (u-x)*512 - 0.5, (v-y)*512 - 0.5
            i, j = floor(px), floor(py)

            def height(a, b):
                tile = image
                if not (0 <= a < 512 and 0 <= b < 512):
                    tile = self.image(z, x + a//512, y + b//512)
                if tile:
                    r, g, blue = tile.getpixel((a % 512, b % 512))
                else:
                    r, g, blue = image.getpixel((min(511, max(0, a)), min(511, max(0, b))))
                return r*256 + g + blue/256 - 32768

            top = (1-px+i)*height(i,j) + (px-i)*height(i+1,j)
            bottom = (1-px+i)*height(i,j+1) + (px-i)*height(i+1,j+1)
            return round((1-py+j)*top + (py-j)*bottom), z
        raise ValueError(f"No elevation at {lon}, {lat}")
