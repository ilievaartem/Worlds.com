"""Recover original avatar models, materials and animation tracks from the ZIP."""
import hashlib
import json
import posixpath
import re
from collections import defaultdict
from pathlib import Path
from PIL import Image, ImageDraw

from avatar_formats import read_bod, read_seq

LIMBS = {'P': 1, 'B': 2, 'N': 3, 'H': 4, 'R': 6, 'U': 7, 'V': 8,
         'L': 11, 'M': 12, 'O': 13, 'X': 16, 'Y': 17, 'Z': 24,
         'I': 19, 'J': 20, 'K': 21, 'W': 15}
JOINTS = {1: 'pelvis', 2: 'back', 3: 'neck', 4: 'head', 6: 'rtshoulder',
          7: 'rtelbow', 8: 'rtwrist', 11: 'lfshoulder', 12: 'lfelbow', 13: 'lfwrist',
          15: 'rthip', 16: 'rtknee', 17: 'rtankle', 19: 'lfhip', 20: 'lfknee', 21: 'lfankle'}
SLOTS = {'upper': [2, 6, 7, 8, 11, 12, 13], 'lower': [1, 15, 16, 19, 20],
         'shoes': [17, 21], 'head': [3, 4]}


def recover_aliases(importer):
    # Parsing Java serialization as data never instantiates Java classes. Cache
    # local paths are metadata only; they are never opened on the host machine.
    import javaobj.v2 as javaobj
    root = javaobj.loads(importer.read('worldplayer.exe/cachedir/cache.index'))[-1]
    entries = list(root.table.annotations.values())[0][1:]
    by_size = defaultdict(set)
    for key, value in zip(entries[::2], entries[1::2]):
        url = str(key._url)
        if '/avatar/' in url or url.startswith('rel:avatar:'):
            name = url.rsplit('/', 1)[-1].removeprefix('rel:avatar:').lower()
            by_size[(posixpath.splitext(name)[1], value.bytes)].add(name)
    aliases, ambiguous = {}, {}
    for path in importer.names.values():
        if not path.startswith('worldplayer.exe/cachedir/'):
            continue
        matches = by_size.get((posixpath.splitext(path)[1], len(importer.read(path))), set())
        if len(matches) == 1:
            aliases[next(iter(matches))] = path
        elif matches:
            ambiguous[path] = sorted(matches)
    return aliases, ambiguous


def tables(data):
    size = int.from_bytes(data[:4], 'big')
    if size != len(data) - 4:
        raise ValueError('Invalid original avatar tables length')
    d = data[4:]
    text = bytes([d[0]] + [d[i] ^ d[i - 1] for i in range(1, len(d))]).decode('utf-8')
    result = {}
    for name, body in re.findall(r'private static String\[\] (\w+)\s*=\s*\{(.*?)\};', text, re.S):
        values = re.findall(r'"([^"\r\n]*)"', body)
        result[name] = dict(zip(values[::2], values[1::2]))
    return result


def dress_model(model, code, texture):
    """Apply the original permitted-avatar T/material/Q subclump instructions."""
    code = code.split('.0', 1)[1].removesuffix('.rwg')
    nodes, materials, current_file = model['nodes'], [], ''
    p, limb, selected = 0, None, None
    defaults = {}

    def subtree(index):
        result = [index]
        for i, n in enumerate(nodes):
            if n['parent'] == index:
                result.extend(subtree(i))
        return result

    def apply(index, material):
        if index is None:
            return
        for i in subtree(index):
            for batch in nodes[i]['batches']:
                batch['texture'] = material
                batch['color'] = [1, 1, 1]

    while p < len(code):
        c = code[p]
        p += 1
        if c in LIMBS or c == 'E':
            limb = next((i for i, n in enumerate(nodes) if n['tag'] == LIMBS.get(c)), None)
            selected = limb
        elif c == 'T':
            m = re.match(r'(\d*)([a-z_]*)', code[p:])
            frame, name = int(m[1] or 0), m[2] or current_file
            current_file = name
            p += len(m[0])
            url = texture(name, frame)
            if not url:
                raise ValueError(f'Missing original avatar texture {name}, frame {frame}')
            materials.append(url)
            apply(selected, url)
        elif c == 'Q':
            # Q switches the active target; the following material reference
            # applies to that original subclump, rather than a guessed body area.
            m = re.match(r'\d+', code[p:])
            if m:
                p += len(m[0])
                descendants = subtree(limb)[1:] if limb is not None else []
                selected = descendants[int(m[0])] if int(m[0]) < len(descendants) else None
        elif c == 'S':
            # Native scale controls used on neck/head by default avatar codes.
            scale = []
            for value in code[p:p + 3]:
                amount = (ord(value.lower()) - 96) * .025615385 if value.isalpha() else 0
                scale.append(1 / (1 - amount) if value.isupper() else 1 - amount)
            if selected is not None and len(scale) == 3:
                nodes[selected]['scale'] = scale
            p += 3
        elif c == 'D':
            p += 1  # Expression delay; expression tracks are not body motion.
        elif c.islower():
            i = ord(c) - 97
            if i < len(materials):
                apply(selected, materials[i])
        elif c.isdigit():
            # Original subclump selection uses Q; digits otherwise denote it.
            m = re.match(r'\d*', code[p:]); p += len(m[0])
        else:
            raise ValueError(f'Unsupported default avatar instruction {c}')
    for node in nodes:
        node['joint'] = JOINTS.get(node['tag'])
        if node['tag'] in JOINTS:
            defaults[node['tag']] = node
    return model


def export_avatars(importer, manifest):
    target = importer.output / 'avatars'
    target.mkdir(exist_ok=True)
    aliases, ambiguous = recover_aliases(importer)
    table_path = next((p for p in importer.names.values() if p.endswith('/cachedir/9o.dat')), None)
    registry_path = next((p for p in importer.names.values() if p.endswith('/cachedir/9s.dat')), None)
    if not table_path or not registry_path:
        raise ValueError('Original cached avatar tables/registry are unavailable')
    original_tables = tables(importer.read(table_path))
    registry = importer.read(registry_path).decode('cp1252')
    report = {'models': 0, 'animations': 0, 'issues': [], 'aliasRecovery': 'Unique extension and byte size in the archived cache index; ambiguous entries retain cache IDs'}

    # Mount logical aliases for the converter's existing texture decoder only.
    # No cached filesystem paths and no original remote URLs are executed/read.
    for name, path in aliases.items():
        logical = 'worldplayer.exe/avatars/' + name
        importer.names[logical.lower()] = path

    def texture(name, frame):
        # Avatar material codes are 1-based, embedded movie indices 0-based.
        return importer.texture(name + '.mov', 'worldplayer.exe/avatars', frame - 1) if frame else importer.texture(name + '.cmp', 'worldplayer.exe/avatars')

    existing = [a for a in manifest.get('avatars', []) if a.get('kind') != 'skeletal']
    for name, path in sorted(aliases.items()):
        if not name.endswith('.bod'):
            continue
        key = name[:-4]
        try:
            code = original_tables['permittedList'].get(key)
            if not code:
                raise ValueError('Missing permitted-avatar material code')
            model = dress_model(read_bod(importer.read(path)), code, texture)
            asset = {'schema': 1, **model, 'source': path, 'originalName': name,
                     'sha256': hashlib.sha256(importer.read(path)).hexdigest(), 'materialCode': code}
            (target / (key + '.json')).write_text(json.dumps(asset, separators=(',', ':'), allow_nan=False))
            block = next((b for b in re.findall(r'(?m)^avatar\s*\n(.*?)^endavatar', registry, re.S | re.M)
                          if re.search(r'(?im)^\s*name\s*=\s*' + re.escape(key) + r'\s*$', b)), '')
            animation_map = {}
            for action, sequence in re.findall(r'(?m)^\s*([\w]+)\s*=\s*([\w-]+)\s*$', block):
                if action not in ('name', 'geometry') and action.lower() not in animation_map:
                    animation_map[action.lower()] = sequence.lower()
            existing.append({'id': '3d-' + key, 'label': key.title(), 'kind': 'skeletal',
                             'source': path, 'modelUrl': '/imported/avatars/' + key + '.json',
                             'bodyType': original_tables.get('humanList', {}).get(key, 'human'),
                             'animations': animation_map, 'joints': len([n for n in model['nodes'] if n['joint']])})
            report['models'] += 1
        except (ValueError, KeyError) as exc:
            report['issues'].append({'source': path, 'detail': str(exc)})
    # All six original bitmap avatars store upper/lower 128px tiles, not
    # temporal frames. Preserve each complete silhouette (and original shadow).
    bitmap_sources = {'penguin':'penguinm','pengo':'pengom','bear':'bearm',
                      'bigfoot':'bigfootm','bird':'birdiem','boxman':'boxmanm'}
    for avatar in existing:
        source = bitmap_sources.get(avatar['id'])
        if not source:
            continue
        url = importer.texture(source + '2v*.mov', 'worldplayer.exe/AvatarGallery/tex')
        if url:
            with Image.open(importer.output / url.removeprefix('/imported/')) as source:
                image = source.convert('RGBA')
                for corner in ((0, 0), (image.width - 1, 0)):
                    ImageDraw.floodfill(image, corner, (0, 0, 0, 0), thresh=0)
                bounds = image.getbbox()
                if bounds:
                    image = image.crop(bounds)
                filename = f"textures/avatar-{avatar['id']}-full.png"
                image.save(importer.output / filename)
                avatar.update(url='/imported/' + filename, aspect=image.width/image.height)
    manifest['avatars'] = existing
    clips = []
    for path in sorted(p for p in set(importer.names.values()) if p.endswith('.seq')):
        name = next((n[:-4] for n, p in aliases.items() if p == path), None)
        try:
            clip = read_seq(importer.read(path))
            key = name or 'cache-' + Path(path).stem
            (target / (key + '.json')).write_text(json.dumps({**clip, 'source': path}, separators=(',', ':'), allow_nan=False))
            clips.append({'id': key, 'label': name or f"{clip['figure']} ({Path(path).stem})", 'duration': clip['duration'],
                          'url': '/imported/avatars/' + key + '.json', 'source': path,
                          'ambiguousAliases': ambiguous.get(path, [])})
        except ValueError as exc:
            report['issues'].append({'source': path, 'detail': str(exc)})
    manifest['avatarAnimations'] = clips
    manifest['avatarSlots'] = SLOTS
    manifest['report']['limitations'] = [s.replace('Binary avatars and some texture variants', 'Binary static RWG and some texture variants') for s in manifest['report'].get('limitations', [])]
    report['animations'] = len(clips)
    manifest['report']['avatarRestoration'] = report
    (target / 'report.json').write_text(json.dumps(report, indent=2))
    return report
