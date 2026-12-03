"""Snapshot only referenced assets for efficient Docker export/builds."""
import argparse
import hashlib
import json
import os
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--directory', type=Path, default=Path('/cache/imported'))
args = parser.parse_args()
source = args.directory.resolve()
index = (source / 'world.json').read_bytes()
target = source.parent / ('export-' + hashlib.sha256(index).hexdigest()[:12])
pending, visited = ['world.json', 'report.json'], set()


def collect(value):
    if isinstance(value, dict):
        for child in value.values():
            collect(child)
    elif isinstance(value, list):
        for child in value:
            collect(child)
    elif isinstance(value, str) and value.startswith('/imported/'):
        pending.append(value.removeprefix('/imported/'))


pending.extend(str(path.relative_to(source)) for path in (source / 'ui').glob('*') if path.is_file())
while pending:
    relative = pending.pop()
    if relative in visited:
        continue
    visited.add(relative)
    path = (source / relative).resolve()
    if not path.is_relative_to(source) or not path.is_file():
        raise ValueError(f'Missing or invalid resource: {relative}')
    destination = target / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    if not destination.exists():
        os.link(path, destination)
    if path.suffix == '.json':
        collect(json.loads(path.read_text(encoding='utf-8')))
print(json.dumps({'stage': str(target), 'files': len(visited), 'indexBytes': len(index)}))
