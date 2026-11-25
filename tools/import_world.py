"""Import selected local Worlds assets. Never executes files from the ZIP."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import posixpath
import re
import struct
import subprocess
import tempfile
import zipfile

from PIL import Image, ImageDraw

from persister import Persister
from rwx import convert_rwx
from lzh2 import sequential_lzh2

ROOT = "worldplayer.exe/"
MAX_ASSET_BYTES = 32 * 1024 * 1024


class Importer:
    def __init__(self, archive, output):
        self.zip = archive
        self.names = {n.lower(): n for n in archive.namelist()}
        self.output = output
        self.texture_cache, self.model_cache = {}, {}
        self.issues = []
        (output / "textures").mkdir(parents=True, exist_ok=True)
        (output / "ui").mkdir(exist_ok=True)

    def read(self, path):
        entry = self.names.get(path.lower())
        if entry is None:
            raise FileNotFoundError(path)
        if self.zip.getinfo(entry).file_size > MAX_ASSET_BYTES:
            raise ValueError(f"Asset exceeds {MAX_ASSET_BYTES} bytes: {path}")
        return self.zip.read(entry)

    def resolve(self, name, base):
        name = name.replace("\\", "/")
        if name.startswith("home:"):
            path = ROOT + name[5:]
        elif re.match(r"^[A-Za-z][\w+.-]*:", name):
            return None
        else:
            path = posixpath.normpath(posixpath.join(base, name))
        if not path.lower().startswith(ROOT):
            return None
        candidates = [path, posixpath.join(base, "tex", name), ROOT + name]
        for candidate in candidates:
            if candidate.lower() in self.names:
                return self.names[candidate.lower()]
        return None

    def issue(self, kind, source, detail):
        self.issues.append({"kind": kind, "source": source, "detail": str(detail)[:800]})

    def texture(self, name, base):
        if not name:
            return None
        key = (base, name)
        if key in self.texture_cache:
            return self.texture_cache[key]
        self.texture_cache[key] = None
        selector = re.search(r"((?:\d+[shv]\*)+)(\.[^.]+)$", name)
        options = dict((axis, int(n)) for n, axis in re.findall(r"(\d+)([shv])\*", selector[1])) if selector else {}
        actual_name = name[:selector.start()] + selector[2] if selector else name
        path = self.resolve(actual_name, base)
        if path is None:
            self.issue("missing-texture", name, base)
            return None
        digest = hashlib.sha256((path.lower() + name).encode()).hexdigest()[:20]
        filename = f"textures/{digest}.png"
        try:
            data = self.read(path)
            if data[:4] in (b"LzH2", b"LzH3", b"KAMv"):
                with tempfile.TemporaryDirectory() as directory:
                    src = Path(directory) / "input.cmp"
                    dest = Path(directory) / "frame%03d.bmp"
                    src.write_bytes(sequential_lzh2(data))
                    result = subprocess.run(["na_game_tool", str(src), str(dest)],
                                            capture_output=True, timeout=20)
                    frames = sorted(Path(directory).glob("frame*.bmp"))
                    if result.returncode or not frames or not frames[0].exists():
                        raise ValueError((result.stdout + result.stderr).decode(errors="replace"))
                    image = Image.open(frames[0]).convert("RGBA")
                    if selector:
                        cols, rows, side = options.get("h", 1), options.get("v", 1), options.get("s", 0)
                        if not 1 <= cols <= 16 or not 1 <= rows <= 16:
                            raise ValueError("Invalid texture tile dimensions")
                        offset = side * cols * rows
                        if len(frames) < offset + cols * rows:
                            raise ValueError(f"Not enough MOV tiles: {len(frames)}")
                        tile_width, tile_height = image.size
                        canvas = Image.new("RGBA", (cols * tile_width, rows * tile_height))
                        for i, frame in enumerate(frames[offset:offset + cols * rows]):
                            with Image.open(frame) as tile:
                                canvas.paste(tile.convert("RGBA"), ((i % cols) * tile_width, (i // cols) * tile_height))
                        image = canvas
                    image.save(self.output / filename)
                if path.lower().endswith(".mov") and not selector:
                    self.issue("animation", path, "Only the first frame is displayed")
            else:
                with Image.open(io.BytesIO(data)) as image:
                    image.convert("RGBA").save(self.output / filename)
            self.texture_cache[key] = "/imported/" + filename
        except (ValueError, OSError, subprocess.TimeoutExpired) as exc:
            self.issue("texture-decode", path, exc)
        return self.texture_cache[key]

    def model(self, name, base):
        key = (base, name)
        if key in self.model_cache:
            return self.model_cache[key]
        self.model_cache[key] = None
        path = self.resolve(name, base)
        if path is None:
            self.issue("missing-model", name, base)
            return None
        try:
            data = self.read(path)
            text = data.decode("cp1252")
            if "clumpbegin" not in text.lower():
                raise ValueError("Only text RWX/RWG models are supported")
            value = convert_rwx(text, lambda n: self.texture(n, posixpath.dirname(path)))
            if value["unsupportedCommands"]:
                self.issue("model-commands", path, value["unsupportedCommands"])
            self.model_cache[key] = value
        except (ValueError, UnicodeError) as exc:
            self.issue("model-decode", path, exc)
        return self.model_cache[key]

    def run(self, world):
        path = ROOT + world
        data = self.read(path)
        graph = Persister(data).parse()
        objects = graph["objects"]
        base = posixpath.dirname(path)
        models = {}
        for obj in objects.values():
            if obj["type"] == "Material" and obj.get("texture"):
                obj["textureUrl"] = self.texture(obj["texture"], base)
            if obj["type"] in ("Shape", "PosableShape") and obj.get("url"):
                if obj["url"] not in models:
                    models[obj["url"]] = self.model(obj["url"], base)
            if obj["type"] == "AnimateAction":
                obj["frameUrls"] = [url for name in (obj.get("frames") or "").split()
                                    if (url := self.texture(name.lstrip('/'), base))]
            if "matrix" in obj:
                # RenderWare stores 3x4 affine data in padded 4x4 records.
                # The fourth element in each row is unused native memory.
                for idx in (3, 7, 11):
                    obj["matrix"][idx] = 0
                obj["matrix"][15] = 1
        rooms = [o for o in objects.values() if o["type"] in ("Room", "WrStaircase")]
        world_obj = objects[graph["root"]]
        avatars = []
        for avatar_id, label, asset in [
            ("penguin", "Пінгвін", "penguinm.mov"),
            ("pengo", "Пінго", "pengom.mov"),
            ("bear", "Ведмідь", "bearm.mov"),
            ("bigfoot", "Бігфут", "bigfootm.mov"),
            ("bird", "Птах", "birdiem.mov"),
            ("boxman", "Коробка", "boxmanm.mov"),
        ]:
            url = self.texture(asset, ROOT + "AvatarGallery/tex")
            if not url:
                continue
            relative = url.removeprefix('/imported/')
            with Image.open(self.output / relative) as original:
                image = original.convert('RGBA')
                # These original billboard images carry a flat edge matte.
                # Remove only the connected corner background, not internal colours.
                for corner in [(0, 0), (image.width - 1, 0)]:
                    ImageDraw.floodfill(image, corner, (0, 0, 0, 0), thresh=0)
                bounds = image.getbbox()
                if bounds:
                    image = image.crop(bounds)
                filename = f"textures/avatar-{avatar_id}.png"
                image.save(self.output / filename)
            avatars.append({"id": avatar_id, "label": label, "url": "/imported/" + filename,
                            "aspect": image.width / image.height,
                            "source": "AvatarGallery/tex/" + asset})
        for name in ("wlogo.gif", "Rtpanel.gif", "Explore.gif", "Friends.gif", "changeav.gif"):
            try:
                (self.output / "ui" / name).write_bytes(self.read(ROOT + name))
            except FileNotFoundError:
                pass
        for name in ("groundzero-map.gif",):
            try:
                (self.output / "ui" / name).write_bytes(self.read(posixpath.join(base, name)))
            except FileNotFoundError:
                pass
        report = {
            "archive": Path(self.zip.filename).name,
            "worldFile": world,
            "worldSha256": hashlib.sha256(data).hexdigest(),
            "objectCount": len(objects), "roomCount": len(rooms),
            "texturesConverted": len(set(v for v in self.texture_cache.values() if v)),
            "modelsConverted": sum(v is not None for v in models.values()),
            "modelCount": len(models),
            "limitations": ["Independent local room server; no original servers are contacted",
                            "Only a documented subset of original actions is interpreted",
                            "MOV textures display their first frame; AnimateAction frame lists are exported",
                            "Binary avatars and some texture variants remain unsupported"],
            "issues": self.issues,
        }
        manifest = {"name": world_obj.get("name"), "defaultRoom": world_obj.get("defaultRoom"),
                    "rooms": [{"id": r["id"], "name": r["name"]} for r in rooms],
                    "graph": graph, "models": models, "avatars": avatars, "report": report}
        (self.output / "world.json").write_text(json.dumps(manifest, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        (self.output / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        print(json.dumps({k: v for k, v in report.items() if k != "issues"}, indent=2), flush=True)
        print(f"Import issues: {len(self.issues)}; details: public/imported/report.json", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive")
    parser.add_argument("--world", default="GroundZero/groundzero.world")
    parser.add_argument("--output", type=Path, default=Path("public/imported"))
    args = parser.parse_args()
    with zipfile.ZipFile(args.archive) as archive:
        Importer(archive, args.output).run(args.world)
