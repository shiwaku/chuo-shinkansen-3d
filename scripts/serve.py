"""Loopback-only viewer for local PMTiles. Never expose a filesystem or a full archive."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from urllib.parse import urlsplit

from archives import Elevation, archive


class TileServer(ThreadingHTTPServer):
    # A single viewport requests vector, shaded relief and terrain simultaneously.
    request_queue_size = 128


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("terrain", type=Path)
    parser.add_argument("vector", type=Path)
    parser.add_argument("--port", default=4173, type=int)
    parser.add_argument("--local", action="store_true")
    args = parser.parse_args()
    dem = Elevation(args.terrain)
    vector = archive(args.vector)
    filename = "ChuoLinear-MapLibre" + ("-Local" if args.local else "") + ".html"
    page = Path(__file__).resolve().parents[1] / filename

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        timeout = 20

        def log_message(self, format, *args):
            pass

        def do_GET(self):
            path = urlsplit(self.path).path
            if path in ["/", "/" + filename]:
                html = page.read_bytes().replace(b"<html ", b'<html data-archives="true" ', 1)
                return self.send_data(html, "text/html; charset=utf-8")
            match = re.fullmatch(r"/tiles/(dem|vector)/(\d{1,2})/(\d{1,6})/(\d{1,6})", path)
            if not match:
                return self.send_error(404)
            kind, *keys = match.groups()
            z, x, y = map(int, keys)
            if not (0 <= z <= dem.maximum and x < 2**z and y < 2**z):
                return self.send_error(400)
            if kind == "vector":
                pbf = vector.get(z, x, y) or b""
                return self.send_data(pbf, "application/x-protobuf", pbf.startswith(b"\x1f\x8b"))
            raw = dem.tile(z, x, y)
            return self.send_data(raw, "image/webp")

        def send_data(self, body, mime, compressed=False):
            self.send_response(204 if body is None else 200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body or b"")))
            self.send_header("Cache-Control", "no-store" if mime.startswith("text/") else "private, max-age=3600")
            if compressed:
                self.send_header("Content-Encoding", "gzip")
            self.end_headers()
            if body:
                try:
                    self.wfile.write(body)
                except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                    pass

    TileServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
