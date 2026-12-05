"""Stage archive I/O in a Linux Docker volume, then publish complete assets."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile
from import_world import Importer
from import_catalog import import_catalog, atomic_json


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('archive', type=Path)
    parser.add_argument('--world', default='GroundZero/groundzero.world')
    parser.add_argument('--all-worlds', action='store_true', help='All worlds are already imported by default')
    parser.add_argument('--avatars-only', action='store_true')
    parser.add_argument('--cache-only', action='store_true', help='Prepare a verified snapshot in the Docker cache without publishing to the bind mount')
    args = parser.parse_args()
    cache = Path('/cache')
    cache.mkdir(exist_ok=True)
    source = args.archive.stat()
    fingerprint = {'size': source.st_size, 'mtime': source.st_mtime_ns}
    marker, cached = cache / 'source.json', cache / 'client.zip'
    if not cached.exists() or not marker.exists() or json.loads(marker.read_text()) != fingerprint:
        temporary = cache / 'client.zip.part'
        print('Copying read-only archive into Docker cache…', flush=True)
        shutil.copyfile(args.archive, temporary)
        temporary.replace(cached)
        atomic_json(marker, fingerprint)
    if args.avatars_only:
        subprocess.run([sys.executable, 'tools/import_world.py', str(cached), '--avatars-only'], check=True)
        return
    output = cache / 'imported'
    output.mkdir(exist_ok=True)
    with zipfile.ZipFile(cached) as archive:
        import_catalog(Importer(archive, output), args.world)
    snapshot = json.loads(subprocess.check_output([sys.executable, 'tools/stage_import.py', '--directory', str(output)], text=True))
    output = Path(snapshot['stage'])
    if args.cache_only:
        print(json.dumps(snapshot), flush=True)
        return
    destination = Path('public/imported')
    destination.mkdir(parents=True, exist_ok=True)
    existing = {str((Path(root) / name).relative_to(destination))
                for root, _, files in os.walk(destination) for name in files}
    created = set()
    for folder in ('textures', 'audio', 'ui', 'avatars', 'worlds'):
        directory = output / folder
        if not directory.exists():
            continue
        for path in directory.rglob('*'):
            if not path.is_file():
                continue
            target = destination / path.relative_to(output)
            if folder in ('textures', 'audio', 'worlds') and str(target.relative_to(destination)) in existing:
                continue
            if target.parent not in created:
                target.parent.mkdir(parents=True, exist_ok=True)
                created.add(target.parent)
            shutil.copyfile(path, target)
    for name in ('report.json', 'world.json'):
        temporary = destination / (name + '.tmp')
        shutil.copyfile(output / name, temporary)
        temporary.replace(destination / name)
    print('Complete catalogue published: public/imported/world.json', flush=True)


if __name__ == '__main__':
    main()
