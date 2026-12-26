"""Import selected local Worlds assets. Never executes files from the ZIP."""
import argparse
import hashlib
import io
import json
import math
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
from rwg import convert_rwg
from lzh2 import sequential_lzh2
from legacy_media import decode_media, assemble_frames
from catalog import resolve_world, namespace_graph

ROOT = "worldplayer.exe/"
MAX_ASSET_BYTES = 32 * 1024 * 1024


def normalize_transform(obj):
    matrix = obj.get('matrix')
    if matrix is None:
        return True
    for index in (3, 7, 11):
        matrix[index] = 0
    matrix[15] = 1
    if all(math.isfinite(value) for value in matrix + obj.get('scale', [])):
        return True
    # A few original files contain genuinely corrupt native transforms. Hide
    # that object, retain its identity and report it; never invent its position.
    obj['invalidTransform'] = True
    obj['flags'] = 0
    obj['matrix'] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    obj['scale'] = [1, 1, 1]
    return False


class Importer:
    def __init__(self, archive, output):
        self.zip = archive
        self.names = {n.lower(): n for n in archive.namelist()}
        self.sources = {}
        self.content_archives = []
        self.mounted = set()
        self.output = output
        self.texture_cache, self.model_cache = {}, {}
        self.media_cache, self.texture_animations = {}, {}
        self.audio_cache = {}
        self.decoded_textures = {}
        self.world_textures = set()
        self.world_media = {}
        self.issues = []
        (output / "textures").mkdir(parents=True, exist_ok=True)
        (output / "ui").mkdir(exist_ok=True)
        (output / "audio").mkdir(exist_ok=True)

    def read(self, path):
        entry = self.names.get(path.lower())
        if entry is None:
            raise FileNotFoundError(path)
        archive, member = self.sources.get(entry, (self.zip, entry))
        if archive.getinfo(member).file_size > MAX_ASSET_BYTES:
            raise ValueError(f"Asset exceeds {MAX_ASSET_BYTES} bytes: {path}")
        return archive.read(member)

    def mount_content(self, base):
        if base in self.mounted:
            return
        self.mounted.add(base)
        path = self.names.get((base + '/content.zip').lower())
        if not path:
            return
        archive = zipfile.ZipFile(io.BytesIO(self.read(path)))
        self.content_archives.append(archive)
        for info in archive.infolist():
            member = info.filename.replace('\\', '/')
            logical = posixpath.normpath(posixpath.join(base, member))
            if info.is_dir() or not logical.startswith(base + '/') or info.file_size > MAX_ASSET_BYTES:
                continue
            if logical.lower() not in self.names:
                self.names[logical.lower()] = logical
                self.sources[logical] = (archive, info.filename)

    def resolve(self, name, base):
        name = name.replace("\\", "/")
        while name.lower().startswith("rel:"):
            name = name[4:]
        # Archived distribution links can refer to an exact local resource.
        # Never fetch the URL or resolve suffixes against a different world.
        legacy = re.fullmatch(r'https?://www-static\.us\.worlds\.net/3DCDup/([^?#]+)', name, re.I)
        if legacy:
            parts = legacy.group(1).split('/')
            if any(part in ('', '.', '..') for part in parts):
                return None
            return self.names.get((ROOT + legacy.group(1)).lower())
        if re.fullmatch(r'avatar:[\w.-]+\.mov', name, re.I):
            stem = name[7:-4].lower()
            return self.names.get(ROOT+'avatargallery/tex/'+stem+'.mov')
        if name.lower().startswith("home:"):
            path = ROOT + name[5:].lstrip('/')
        elif re.match(r"^[A-Za-z][\w+.-]*:", name):
            return None
        else:
            path = posixpath.normpath(posixpath.join(base, name))
        if not path.lower().startswith(ROOT):
            return None
        candidates = [path, posixpath.join(base, "tex", name), ROOT + name]
        # Bundles sometimes rename a top-level world folder (action → ActionWorld).
        # Only try that world's own resource suffix; never choose a global basename.
        suffix = name[5:].lstrip('/') if name.lower().startswith('home:') else name
        if '/' in suffix:
            candidates.append(posixpath.join(base, suffix.split('/', 1)[1]))
        for candidate in candidates:
            if candidate.lower() in self.names:
                return self.names[candidate.lower()]
        # The same eight wall panels ship in two PolyGram bundles.
        if re.fullmatch(r'tex/hhatwl[1-8]\.cmp', name, re.I):
            return self.names.get(ROOT+'polygram/'+name.lower())
        return None

    def audio(self, name, base):
        path = self.resolve(name, base)
        if path is None:
            self.issue('missing-audio', name, base)
            return None
        if path in self.audio_cache:
            return self.audio_cache[path]
        self.audio_cache[path] = None
        try:
            data = self.read(path)
            extension = posixpath.splitext(path)[1].lower()
            if extension not in ('.wav', '.mp3', '.ogg', '.mid', '.midi'):
                raise ValueError('Unsupported local audio format')
            digest = hashlib.sha256(data).hexdigest()[:20]
            target = self.output / 'audio' / (digest + ('.wav' if extension in ('.mid', '.midi') else extension))
            if target.exists() and target.stat().st_size:
                pass
            elif extension in ('.mid', '.midi'):
                with tempfile.TemporaryDirectory() as directory:
                    source = Path(directory) / 'source.mid'
                    source.write_bytes(data)
                    subprocess.run(['timidity', '-c', '/etc/timidity/timidity.cfg', '-Ow', '-s', '22050', '-o', str(target), str(source)],
                                   check=True, capture_output=True, timeout=40)
                if target.stat().st_size > 64 * 1024 * 1024:
                    target.unlink()
                    raise ValueError('Rendered MIDI exceeds 64 MiB')
            else:
                target.write_bytes(data)
            self.audio_cache[path] = '/imported/audio/' + target.name
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            self.issue('audio-decode', path, exc)
        return self.audio_cache[path]

    def issue(self, kind, source, detail):
        self.issues.append({"kind": kind, "source": source, "detail": str(detail)[:800]})

    def media(self, name, base):
        """Return every decoded image; the scene consumer decides its meaning."""
        selector = re.search(r"((?:\d+[shv]\*)+)(\.[^.]+)$", name)
        options = dict((axis, int(n)) for n, axis in re.findall(r"(\d+)([shv])\*", selector[1])) if selector else {}
        actual = name[:selector.start()] + selector[2] if selector else name
        def find_media(actual, selection):
            found = self.resolve(actual,base)
            if found:
                return found
            if actual.lower().endswith('.cmp') and (selection.get('h',1)>1 or selection.get('v',1)>1):
                stem=posixpath.splitext(actual)[0]
                rows,cols=selection.get('v',1),selection.get('h',1)
                if 1<=rows<=16 and 1<=cols<=16:
                    tiles=[self.resolve(f'{stem}{row}{col}.cmp',base) for row in range(rows,0,-1) for col in range(1,cols+1)]
                    if all(tiles):
                        return tiles[0][:-len(f'{rows}1.cmp')]+'.cmp'
            return None
        path = find_media(actual,options)
        if selector:
            # Native selectors follow a basename which may itself end in digits
            # (sky1 + 2h*2v*). Prefer the longest real basename even if sky.mov
            # also exists; a greedy numeric regex otherwise steals its digits.
            for start in reversed(range(selector.start() + 1, selector.end())):
                candidate = re.fullmatch(r'((?:\d+[shv]\*)+)(\.[^.]+)', name[start:])
                if candidate:
                    candidate_options = dict((axis, int(n)) for n, axis in re.findall(r'(\d+)([shv])\*', candidate[1]))
                    found = find_media(name[:start] + candidate[2], candidate_options)
                    if found and all(1 <= candidate_options.get(axis, 1) <= 16 for axis in ('h', 'v')):
                        path, options = found, candidate_options
                        break
        if path is None:
            self.issue('missing-texture', name, base)
            return None
        key = (path, tuple(sorted(options.items())))
        if key in self.media_cache:
            if self.media_cache[key]:
                self.world_media[key] = self.media_cache[key]
            return self.media_cache[key]
        self.media_cache[key] = None
        try:
            tiled = path.lower().endswith('.cmp') and (options.get('h',1) > 1 or options.get('v',1) > 1)
            if tiled:
                stem = posixpath.splitext(path)[0]
                members = [self.names.get(f'{stem}{row}{col}.cmp'.lower())
                           for row in range(options.get('v',1),0,-1) for col in range(1,options.get('h',1)+1)]
                if all(members):
                    tiles = [self.decode_asset(member)['frames'][0] for member in members]
                    frames = assemble_frames({'frames':tiles},options,self.output)
                    decoded = {'format':'CMP tiles','timed':False,'durations':[0],'loop':0}
                else:
                    # Preserve the actual low-resolution base when the archive
                    # omits its high-resolution pieces. Report that fallback.
                    decoded = self.decode_asset(path)
                    frames = decoded['frames'][:1]
                    self.issue('texture-resolution',name,'High-resolution CMP tiles absent; original base image retained')
            else:
                decoded = self.decode_asset(path)
                frames = assemble_frames(decoded, options, self.output)
            result = {**decoded, 'frames': frames, 'options': options, 'source': path}
            if decoded['timed'] and len(frames) > 1:
                self.texture_animations[frames[0]] = {k:result[k] for k in ('frames','durations','loop','format')}
            self.media_cache[key] = result
            self.world_media[key] = result
            return result
        except (ValueError, OSError, subprocess.SubprocessError) as exc:
            self.issue('texture-decode', path, exc)
            return None

    def decode_asset(self, path):
        data = self.read(path)
        try:
            return decode_media(data, self.output)
        except (ValueError,OSError,subprocess.SubprocessError) as original:
            # One archive sky CMP suffered text-mode CRLF conversion. Recover
            # only from an unambiguous archived binary with identical bytes
            # after that loss transformation (or a strictly truncated suffix).
            if len(data) < 1024:
                raise
            copies = {}
            for candidate in set(self.names.values()):
                if candidate != path and posixpath.basename(candidate).lower() == posixpath.basename(path).lower():
                    other = self.read(candidate)
                    if len(data) < len(other) <= len(data)+16 and (other.startswith(data) or other.replace(b'\r\n',b'\n') == data):
                        copies[other] = candidate
            if len(copies) != 1:
                raise original
            recovered,source = next(iter(copies.items()))
            result = decode_media(recovered,self.output)
            self.issue('texture-recovered',path,f'Unambiguous archived binary copy repaired byte loss: {source}')
            return result

    def texture(self, name, base, frame=None):
        if not name:
            return None
        key = (base, name, frame)
        if key not in self.texture_cache:
            self.texture_cache[key] = None
            media = self.media(name, base)
            if media:
                # Native side selectors are 1-based; embedded movieFrame is 0-based.
                selected = frame if frame is not None else media['options'].get('s', 1) - 1
                if 0 <= selected < len(media['frames']):
                    self.texture_cache[key] = media['frames'][selected]
                else:
                    self.issue('texture-frame', name, f'Frame {selected} outside {len(media["frames"])} decoded images')
        url = self.texture_cache[key]
        if url:
            self.world_textures.add(url)
        return url

    def hologram(self, name, base):
        media = self.media(name, base)
        if not media:
            return []
        count = media['options'].get('s', len(media['frames']))
        if count < 1 or count > len(media['frames']):
            self.issue('texture-frame', name, f'{count} sides requested but {len(media["frames"])} decoded')
            return []
        frames = media['frames'][:count]
        if media['timed']:
            self.world_textures.update(media['frames'])
            return frames[:1]  # GIF timing is handled by the material player.
        # Billboard sources carry an edge matte. Preserve their original canvas
        # and pivot while removing only connected corner background pixels.
        cutouts = []
        for url in frames:
            relative = url.removeprefix('/imported/')
            target = self.output / (relative[:-4] + '-cutout.png')
            if not target.exists():
                with Image.open(self.output / relative) as original:
                    image = original.convert('RGBA')
                for corner in [(0,0),(image.width-1,0)]:
                    ImageDraw.floodfill(image,corner,(0,0,0,0),thresh=0)
                image.save(target)
            cutouts.append('/imported/textures/' + target.name)
        frames = cutouts
        self.world_textures.update(frames)
        return frames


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
            resolver = lambda n: self.texture(n, posixpath.dirname(path))
            if data[:4] == b'ZZZ[':
                value = convert_rwg(data, resolver)
            else:
                text = data.decode("cp1252")
                if "clumpbegin" not in text.lower():
                    raise ValueError("Unrecognized model format")
                value = convert_rwx(text, resolver)
            if value["unsupportedCommands"]:
                self.issue("model-commands", path, value["unsupportedCommands"])
            self.model_cache[key] = value
        except (ValueError, UnicodeError) as exc:
            self.issue("model-decode", path, exc)
        return self.model_cache[key]

    def compile_world(self, world):
        self.world_textures = set()
        self.world_media = {}
        path = ROOT + world
        data = self.read(path)
        graph = Persister(data).parse()
        objects = graph["objects"]
        base = posixpath.dirname(path)
        self.mount_content(base)
        models = {}
        issue_start = len(self.issues)
        for obj in objects.values():
            if obj["type"] in ("Material", "ScapePicTexture"):
                texture = obj.get('texture')
                embedded = objects.get(obj.get('embeddedTexture'), {})
                texture = texture or embedded.get('texture')
                movie = objects.get(embedded.get('movieRef') or obj.get('movieRef'), {})
                texture = texture or movie.get('movie')
                if texture:
                    obj["textureUrl"] = self.texture(texture, base, embedded.get('movieFrame', obj.get('movieFrame')))
            if obj["type"] in ("Shape", "PosableShape", "SubclumpShape", "VehicleShape") and obj.get("url"):
                if obj["url"] not in models:
                    models[obj["url"]] = self.model(obj["url"], base)
            if obj["type"] in ("AnimateAction", "AnimatingDoor"):
                obj["frameUrls"] = [url for name in (obj.get("frames") or "").split()
                                    if (url := self.texture(name.lstrip('/'), base))]
            if obj['type'] == 'Hologram':
                movie = obj.get('movie') or objects.get(obj.get('embeddedMovie'), {}).get('movie')
                if movie:
                    obj['sideUrls'] = self.hologram(movie, base)
                    obj['textureUrl'] = next(iter(obj['sideUrls']), None)
            if obj['type'] == 'Sound' and obj.get('sound'):
                obj['audioUrl'] = self.audio(obj['sound'], base)
            if obj['type'] == 'AnimatingDoor':
                for key in ('openSound', 'closeSound'):
                    if obj.get(key):
                        obj[key + 'Url'] = self.audio(obj[key], base)
            if obj['type'] == 'WebPageWall':
                self.issue('web-page', world, 'Embedded web content is not executed; only the original link is offered')
            if obj['type'] in ('VideoWall', 'VideoTexture'):
                self.issue('native-effect', world, f'{obj["type"]}: static surface is preserved; native video is not reproduced')
            if not normalize_transform(obj):
                self.issue('damaged-transform', world, f'Object {obj["id"]} ({obj["type"]}) has a non-finite transform and is hidden')
        for obj in objects.values():
            if obj['type'] == 'Hologram' and obj.get('images'):
                obj['sideUrls'] = [objects[ref]['textureUrl'] for ref in obj['images'] if objects.get(ref, {}).get('textureUrl')]
                obj['textureUrl'] = next(iter(obj['sideUrls']), None)
        rooms = [o for o in objects.values() if o["type"] in ("Room", "WrStaircase", "WrRamp", "Stair")]
        world_obj = objects[graph["root"]]
        avatars = []
        for avatar_id, label, asset in ([
            ("penguin", "Пінгвін", "penguinm.mov"),
            ("pengo", "Пінго", "pengom.mov"),
            ("bear", "Ведмідь", "bearm.mov"),
            ("bigfoot", "Бігфут", "bigfootm.mov"),
            ("bird", "Птах", "birdiem.mov"),
            ("boxman", "Коробка", "boxmanm.mov"),
        ] if not getattr(self, '_avatars_done', False) else []):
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
        self._avatars_done = True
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
            "texturesConverted": len(self.world_textures),
            "modelsConverted": sum(v is not None for v in models.values()),
            "modelCount": len(models),
            "emptyModels": sum(v is not None and not any(b['positions'] for b in v['batches']) for v in models.values()),
            'media': {'resources':len(self.world_media), 'decodedFrames':sum(len(m['frames']) for m in self.world_media.values()),
                      'timedResources':sum(m['timed'] for m in self.world_media.values()),
                      'directionalHolograms':sum(len(o.get('sideUrls', [])) > 1 for o in objects.values())},
            "limitations": ["Independent local room server; no original servers are contacted",
                            "Only a documented subset of original actions is interpreted",
                            "MOV frames, tiles and hologram directions are decoded separately; action timing is preserved",
                            "RWG texture bindings and native video remain incomplete; see per-world issues"],
            "issues": self.issues[issue_start:],
        }
        tracks = []
        for entry in self.names.values():
            if entry.lower().startswith(base.lower() + '/') and entry.lower().endswith(('.wav', '.mp3', '.mid', '.midi')):
                if (url := self.audio('home:' + entry[len(ROOT):], base)):
                    tracks.append({'id': entry, 'name': posixpath.basename(entry), 'worldId': world, 'url': url})
                if len(tracks) >= 2:
                    break
        manifest = {"name": world_obj.get("name"), "defaultRoom": world_obj.get("defaultRoom"),
                    "rooms": [{"id": r["id"], "name": r["name"]} for r in rooms],
                    "graph": graph, "models": models, "avatars": avatars, "report": report, 'audioTracks': tracks,
                    'textureAnimations': {url:animation for url,animation in self.texture_animations.items() if url in self.world_textures}}
        report['issues'] = self.issues[issue_start:]
        return manifest

    def run_core(self, world, additional=(), all_worlds=False):
        paths = sorted(n[len(ROOT):] for n in self.zip.namelist() if n.startswith(ROOT) and n.lower().endswith('.world'))
        world = resolve_world('home:' + world, world, paths)
        if not world:
            raise ValueError('Primary world not found in archive')
        selected = {world.lower(), *(value.lower() for value in additional)}
        defaults = ['AvatarGallery/avatar.world', 'DressingRoom/dressingroom.world', 'Dcn/dcn.world',
                    'GroundZero14/groundzero.world', 'Hub/hub.world', 'City/city.world', 'Garden/garden.world',
                    'Mountain/mountain.world', 'Atlantis/atlantis.world', 'BowieWorld/bowieworld.world',
                    'WorldsMall/worldsmall.world', 'Tutorial/tutorial.world', 'WorldsChat/hub22.world',
                    'AnimalHouse/AnimalHouse.world', 'ActionWorld/Action.world']
        selected.update(value.lower() for value in defaults)
        manifest = self.compile_world(world)
        manifest['worlds'], manifest['catalog'] = [], []
        for index, path in enumerate([world] + [p for p in paths if p != world]):
            entry = {'id': path, 'name': posixpath.splitext(posixpath.basename(path))[0], 'status': 'compatible'}
            try:
                if path != world:
                    parsed = Persister(self.read(ROOT + path)).parse()
                    root = parsed['objects'][parsed['root']]
                    if root['type'] != 'World':
                        raise ValueError('This file is an object/template rather than a navigable world')
                    entry['name'] = root.get('name') or entry['name']
                if not all_worlds and path.lower() not in selected:
                    manifest['catalog'].append(entry)
                    continue
                part = manifest if index == 0 else self.compile_world(path)
                graph = part['graph'] if index == 0 else namespace_graph(part['graph'], index * 1_000_000)
                room_list = []
                for obj in graph['objects'].values():
                    obj['sourceWorldId'] = path
                    if obj['type'] in ('Room', 'WrStaircase', 'WrRamp'):
                        room_list.append({'id': obj['id'], 'name': obj['name'], 'worldId': path})
                    for key in ('farWorld', 'world'):
                        if obj.get(key):
                            obj[key + 'Id'] = resolve_world(obj[key], path, paths)
                    if index and obj['type'] in ('Shape', 'PosableShape') and obj.get('url'):
                        original = obj['url']
                        obj['url'] = path + '::' + original
                        manifest['models'][obj['url']] = part['models'].get(original)
                if index:
                    manifest['graph']['objects'].update(graph['objects'])
                    manifest['rooms'].extend(room_list)
                    manifest['audioTracks'].extend(part['audioTracks'])
                else:
                    manifest['rooms'] = room_list
                entry.update(status='ready', name=part['name'], roomCount=len(room_list))
                manifest['worlds'].append({'id': path, 'name': part['name'], 'defaultRoom': part['defaultRoom'],
                                           'rooms': [r['id'] for r in room_list], 'report': dict(part['report'])})
                print(f'Imported {path}: {len(room_list)} rooms', flush=True)
            except (ValueError, OSError, RecursionError, UnicodeError) as exc:
                entry.update(status='unsupported', error=str(exc)[:500])
            manifest['catalog'].append(entry)
        manifest['report']['catalogWorlds'] = len(manifest['catalog'])
        manifest['report']['importedWorlds'] = len(manifest['worlds'])
        manifest['report']['totalRooms'] = len(manifest['rooms'])
        manifest['report']['audioConverted'] = sum(bool(v) for v in self.audio_cache.values())
        manifest['report']['totalObjects'] = len(manifest['graph']['objects'])
        manifest['report']['totalTextures'] = len({v for v in self.texture_cache.values() if v})
        manifest['report']['totalModels'] = sum(v is not None for v in self.model_cache.values())
        from import_avatars import export_avatars
        export_avatars(self, manifest)
        (self.output / "world.json").write_text(json.dumps(manifest, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        report = manifest['report']
        (self.output / "report.json").write_text(json.dumps({**report, 'worlds': manifest['worlds'], 'catalog': manifest['catalog']}, indent=2, ensure_ascii=False), encoding="utf-8")
        print(json.dumps({k: v for k, v in report.items() if k != "issues"}, indent=2), flush=True)
        print(f"Import issues: {len(self.issues)}; details: public/imported/report.json", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive")
    parser.add_argument("--world", default="GroundZero/groundzero.world")
    parser.add_argument("--output", type=Path, default=Path("public/imported"))
    parser.add_argument('--include', action='append', default=[], help='Additional archive .world path to import')
    parser.add_argument('--all-worlds', action='store_true', help='Import resources for every readable world; can be slow and large')
    parser.add_argument('--avatars-only', action='store_true', help='Update articulated avatar assets in an existing import')
    args = parser.parse_args()
    with zipfile.ZipFile(args.archive) as archive:
        importer = Importer(archive, args.output)
        if args.avatars_only:
            from import_avatars import export_avatars
            manifest = json.loads((args.output / 'world.json').read_text(encoding='utf-8'))
            print(json.dumps(export_avatars(importer, manifest), indent=2))
            (args.output / 'world.json').write_text(json.dumps(manifest, ensure_ascii=False, allow_nan=False), encoding='utf-8')
            report_path = args.output / 'report.json'
            if report_path.exists():
                report = json.loads(report_path.read_text(encoding='utf-8'))
                report.update(avatarRestoration=manifest['report']['avatarRestoration'], limitations=manifest['report']['limitations'])
                report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
        else:
            from import_catalog import import_catalog
            import_catalog(importer, args.world)
