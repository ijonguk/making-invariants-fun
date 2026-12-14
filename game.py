"""Preview the static build with editable patient files."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class StaticGame(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        built = Path(super().translate_path(path))
        if built.parent == Path(self.directory) / "patients" and built.suffix == ".json":
            return str(Path(__file__).resolve().parent / "patients" / built.name)
        return str(built)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8424)
    args = parser.parse_args()
    directory = Path(__file__).resolve().parent / "dist"
    if not (directory / "index.html").is_file():
        parser.error("Run npm run build first.")
    handler = partial(StaticGame, directory=str(directory))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"http://127.0.0.1:{args.port}", flush=True)
        server.serve_forever()
