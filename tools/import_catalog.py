"""Import the complete archive as atomic, lazy world packets and a local index."""
import hashlib
import io
import json
from pathlib import Path
import posixpath
import zipfile
from catalog import namespace_graph, resolve_world

ROOT = 'worldplayer.exe/'
ROOMS = {'Room', 'WrStaircase', 'WrRamp', 'Stair'}
CORE = {'GroundZero/groundzero.world', 'AvatarGallery/avatar.world', 'DressingRoom/dressingroom.world',
        'Dcn/dcn.world', 'GroundZero14/groundzero.world', 'Hub/hub.world', 'City/city.world',
        'Garden/garden.world', 'Mountain/mountain.world', 'Atlantis/atlantis.world',
        'BowieWorld/bowieworld.world', 'WorldsMall/worldsmall.world', 'Tutorial/tutorial.world',
        'WorldsChat/hub22.world', 'AnimalHouse/AnimalHouse.world', 'ActionWorld/Action.world'}


def atomic_json(path, value):
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')), encoding='utf-8')
    temporary.replace(path)


def mount_extra(importer):
    path = importer.names.get((ROOT + 'extra.zip').lower())
    if not path:
        return
    # The outer archive is trusted only as data; members remain bounded and virtual.
    archive = zipfile.ZipFile(io.BytesIO(importer.zip.read(path)))
    importer.content_archives.append(archive)
    for info in archive.infolist():
        name = info.filename.replace('\\', '/')
        if name.lower().startswith('extra/'):
            name = name[6:]
        name = posixpath.normpath(name)
        if info.is_dir() or name.startswith(('../', '/')) or ':' in name or name == '..' or info.file_size > 32 * 1024 * 1024:
            continue
        logical = ROOT + 'Extra/' + name
        if logical.lower() not in importer.names:
            importer.names[logical.lower()] = logical
            importer.sources[logical] = (archive, info.filename)


def import_catalog(importer, primary):
    original = sorted(n[len(ROOT):] for n in importer.zip.namelist() if n.startswith(ROOT) and n.lower().endswith('.world'))
    mount_extra(importer)
    extra = sorted(n[len(ROOT):] for n in importer.names.values() if n.startswith(ROOT + 'Extra/') and n.lower().endswith('.world'))
    paths = [primary] + [p for p in original if p != primary] + extra
    packet_dir = importer.output / 'worlds'
    packet_dir.mkdir(exist_ok=True)
    converters = ('persister.py', 'catalog.py', 'rwx.py', 'rwg.py', 'import_world.py', 'import_catalog.py', 'lzh2.py', 'legacy_media.py')
    archive_signature = '\n'.join(f'{info.filename}:{info.CRC}:{info.file_size}' for info in importer.zip.infolist()).encode()
    revision = hashlib.sha256(archive_signature + b''.join((Path('tools') / name).read_bytes() for name in converters)).hexdigest()
    manifest = None
    worlds, catalog, rooms, reports = [], [], [], []
    total_objects = total_models = 0
    all_textures, all_audio = set(), set()
    all_room_ids = set()
    for ordinal, path in enumerate(paths):
        entry = {'id': path, 'name': posixpath.splitext(posixpath.basename(path))[0], 'status': 'unsupported'}
        try:
            raw = importer.read(ROOT + path)
            digest = hashlib.sha256(path.encode() + raw + revision.encode()).hexdigest()[:24]
            packet_path = packet_dir / (digest + '.json')
            if packet_path.exists():
                part = json.loads(packet_path.read_text(encoding='utf-8'))
            else:
                part = importer.compile_world(path)
                if part['graph']['objects'][part['graph']['root']]['type'] != 'World':
                    raise ValueError('Object/template file; not a navigable world')
                # Retain all v0.5 room/bookmark IDs. Large original IDs elsewhere
                # need a billion-wide namespace, not the former million-wide one.
                offset = ordinal * (1_000_000 if path in CORE else 1_000_000_000)
                graph = namespace_graph(part['graph'], offset)
                for obj in graph['objects'].values():
                    obj['sourceWorldId'] = path
                    for key in ('farWorld', 'world'):
                        if obj.get(key):
                            obj[key + 'Id'] = resolve_world(obj[key], path, paths)
                    if ordinal and obj['type'] in ('Shape', 'PosableShape', 'SubclumpShape', 'VehicleShape') and obj.get('url'):
                        obj['url'] = path + '::' + obj['url']
                if ordinal:
                    part['models'] = {path + '::' + k: v for k, v in part['models'].items()}
                part['graph'] = graph
                part['rooms'] = [{'id': o['id'], 'name': o.get('name') or str(o['id']), 'worldId': path}
                                 for o in graph['objects'].values() if o['type'] in ROOMS]
                if not part['rooms']:
                    raise ValueError('World contains no navigable rooms')
                if not any(r['name'] == part['defaultRoom'] for r in part['rooms']):
                    part['report']['issues'].append({'kind': 'default-room', 'source': path, 'detail': 'Default room absent; first available room selected'})
                    part['defaultRoom'] = part['rooms'][0]['name']
                atomic_json(packet_path, part)
            ids = {r['id'] for r in part['rooms']}
            if ids & all_room_ids:
                raise ValueError('Room namespace collision')
            all_room_ids.update(ids)
            report = dict(part['report'])
            reports.append({'id': path, **report})
            # Full issues live in each packet and report.json. Keep the catalogue small.
            report['issueCount'] = len(report['issues'])
            report['issues'] = report['issues'][:100]
            definition = {'id': path, 'name': part['name'] or entry['name'], 'defaultRoom': part['defaultRoom'],
                          'rooms': [r['id'] for r in part['rooms']], 'report': report,
                          'assetUrl': '/imported/worlds/' + packet_path.name, 'eager': path == primary, 'baseline': path in CORE}
            worlds.append(definition)
            rooms.extend(part['rooms'])
            entry.update(name=definition['name'], status='ready', roomCount=len(part['rooms']), issueCount=report['issueCount'])
            if manifest is None:
                manifest = part
            total_objects += report['objectCount']
            total_models += report['modelsConverted']
            all_textures.update(o.get('textureUrl') for o in part['graph']['objects'].values() if o.get('textureUrl'))
            all_textures.update(url for o in part['graph']['objects'].values() for url in o.get('frameUrls', []))
            all_textures.update(b['texture'] for model in part['models'].values() if model for b in model['batches'] if b.get('texture'))
            all_audio.update(track['url'] for track in part.get('audioTracks', []))
            all_audio.update(o[key] for o in part['graph']['objects'].values() for key in ('audioUrl', 'openSoundUrl', 'closeSoundUrl') if o.get(key))
            print(f'[{ordinal + 1}/{len(paths)}] {path}: {len(part["rooms"])} rooms; {report["issueCount"]} issues', flush=True)
        except (ValueError, OSError, RecursionError, UnicodeError, KeyError, RuntimeError) as exc:
            entry.update(status='unsupported', error=str(exc)[:500])
            print(f'[{ordinal + 1}/{len(paths)}] BLOCKED {path}: {exc}', flush=True)
        catalog.append(entry)
    if manifest is None:
        raise ValueError('No worlds could be imported')
    manifest.update(schema=2, worlds=worlds, catalog=catalog, rooms=rooms)
    manifest['report'].update(catalogWorlds=len(catalog), importedWorlds=len(worlds), totalRooms=len(rooms),
                              totalObjects=total_objects, totalModels=total_models, totalTextures=len(all_textures),
                              audioConverted=len(all_audio))
    from import_avatars import export_avatars
    export_avatars(importer, manifest)
    atomic_json(importer.output / 'report.json', {**manifest['report'], 'worlds': reports, 'catalog': catalog})
    # Publish only after every packet is complete. A live client keeps its old index until now.
    atomic_json(importer.output / 'world.json', manifest)
    print(json.dumps({k: v for k, v in manifest['report'].items() if k != 'issues'}, ensure_ascii=False), flush=True)
