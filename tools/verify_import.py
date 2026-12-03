"""Verify every published world packet, namespace and local asset reference."""
import argparse
from collections import Counter
import json
import os
from pathlib import Path, PurePosixPath
from import_catalog import atomic_json, ROOMS


def verify(directory):
    manifest = json.loads((directory / 'world.json').read_text(encoding='utf-8'))
    issues, asset_urls, ids, rows = Counter(), set(), set(), []
    missing, collisions, broken_rooms = [], [], []
    for world in manifest['worlds']:
        path = directory / world['assetUrl'].removeprefix('/imported/')
        part = json.loads(path.read_text(encoding='utf-8'))
        objects = part['graph']['objects']
        current = set(objects)
        collisions.extend(current & ids)
        ids.update(current)
        for room_id in world['rooms']:
            if objects.get(str(room_id), {}).get('type') not in ROOMS:
                broken_rooms.append({'world': world['id'], 'room': room_id})
        def walk(value):
            if isinstance(value, dict):
                for child in value.values():
                    walk(child)
            elif isinstance(value, list):
                for child in value:
                    walk(child)
            elif isinstance(value, str) and value.startswith('/imported/'):
                asset_urls.add(value)
        walk(part)
        issues.update(issue['kind'] for issue in part['report']['issues'])
        rows.append({'id': world['id'], 'rooms': len(world['rooms']), 'models': part['report']['modelsConverted'],
                     'modelCount': part['report']['modelCount'], 'issues': len(part['report']['issues'])})
    # Enumerate once: Path.resolve/stat for every asset entails tens of
    # thousands of round trips on a Windows Docker bind mount.
    existing = {str((Path(root) / name).relative_to(directory)).replace('\\', '/')
                for root, _, files in os.walk(directory) for name in files}
    for asset in sorted(asset_urls):
        relative = asset.removeprefix('/imported/')
        parts = PurePosixPath(relative)
        if parts.is_absolute() or '..' in parts.parts or '\\' in relative or relative not in existing:
            missing.append(asset)
    report = {'worlds': len(manifest['worlds']), 'rooms': len(manifest['rooms']), 'catalogFiles': len(manifest['catalog']),
              'objects': len(ids), 'localAssets': len(asset_urls), 'missingAssets': missing,
              'namespaceCollisions': collisions, 'brokenRooms': broken_rooms, 'issueCounts': dict(issues), 'worldResults': rows,
              'unsupported': [entry for entry in manifest['catalog'] if entry['status'] != 'ready']}
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--directory', type=Path, default=Path('public/imported'))
    parser.add_argument('--output', type=Path, default=Path('artifacts/import-integrity.json'))
    args = parser.parse_args()
    report = verify(args.directory)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    atomic_json(args.output, report)
    print(json.dumps({k: v for k, v in report.items() if k not in ('worldResults', 'unsupported')}, ensure_ascii=False))
    raise SystemExit(bool(report['missingAssets'] or report['namespaceCollisions'] or report['brokenRooms']))
