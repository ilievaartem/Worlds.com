"""Bounded native image decoding, separate from scene playback semantics.

A Worlds MOV contains images: tiles, directions or animation frames depending
on its consumer. Its extension alone does not imply a timed movie.
"""
import hashlib
import io
import json
from pathlib import Path
import struct
import subprocess
import tempfile
from PIL import Image, ImageSequence
from lzh2 import sequential_lzh2

MAX_FRAMES = 512
MAX_PIXELS = 64 * 1024 * 1024
REVISION = b'worlds-media-v2'


def unpack_lzh3(data):
    """Demultiplex LzH3 using the published NihAV container layout.

    Member names never become filesystem paths; embedded code is never run.
    """
    if len(data) < 16 or data[:4] != b'LzH3':
        raise ValueError('Invalid LzH3 header')
    count = struct.unpack_from('<I', data, 12)[0]
    if not 1 <= count <= 8:
        raise ValueError('Invalid LzH3 stream count')
    offset = 64 + count * 8
    streams = [bytearray() for _ in range(count)]
    for _ in streams:
        end = data.find(b'\0', offset, offset + 1024)
        if end < 0:
            raise ValueError('Truncated LzH3 member name')
        offset = end + 1
    while offset < len(data):
        if offset + 3 > len(data):
            raise ValueError('Truncated LzH3 packet')
        stream, size = struct.unpack_from('<BH', data, offset)
        offset += 3
        if not size:
            break
        if stream >= count or offset + 2 + size + 1 > len(data):
            raise ValueError('Invalid LzH3 packet bounds')
        offset += 2
        streams[count - 1 - stream].extend(data[offset:offset + size + 1])
        offset += size + 1
    videos = [bytes(s) for s in streams if s[:4] == b'LzH2']
    if len(videos) != 1:
        raise ValueError('LzH3 must contain exactly one supported LzH2 video stream')
    return videos[0]


def decode_media(data, output):
    digest = hashlib.sha256(REVISION + data).hexdigest()[:24]
    cache = output / '.media' / (digest + '.json')
    if cache.exists():
        info=json.loads(cache.read_text())
        # Older cache entries treated a missing GIF loop extension as infinite.
        # Read the source metadata to preserve play-once semantics on cache hits.
        if info.get('timed') and info.get('format') == 'GIF':
            with Image.open(io.BytesIO(data)) as image:
                info['loop']=image.info.get('loop',-1)
        return info
    frames, durations = [], []
    pixel_count = 0
    def save(image, duration=0):
        nonlocal pixel_count
        pixel_count += image.width * image.height
        if len(frames) >= MAX_FRAMES or pixel_count > MAX_PIXELS:
            raise ValueError('Decoded media exceeds frame/pixel limit')
        relative = f'textures/{digest}-{len(frames):04d}.png'
        image.convert('RGBA').save(output / relative)
        frames.append('/imported/' + relative)
        durations.append(max(10, int(duration)) if duration else 0)
    magic = data[:4]
    if magic in (b'LzH2', b'LzH3'):
        native = unpack_lzh3(data) if magic == b'LzH3' else data
        if len(native) < 34:
            raise ValueError('Truncated native movie')
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'source.cmp'
            source.write_bytes(sequential_lzh2(native))
            result = subprocess.run(['na_game_tool', str(source), str(Path(directory) / 'frame%04d.bmp')],
                                    capture_output=True, timeout=25)
            images = sorted(Path(directory).glob('frame*.bmp'))
            if result.returncode or not images:
                raise ValueError((result.stdout + result.stderr).decode(errors='replace')[:800])
            if len(images) > MAX_FRAMES:
                raise ValueError('Native movie exceeds frame limit')
            for path in images:
                with Image.open(path) as image:
                    save(image)
        # Native Material/Hologram consumers select frames explicitly; no
        # invented FPS is assigned to a texture atlas or directional sprite.
        info = {'format':magic.decode(), 'timed':False, 'loop':0}
    elif magic == b'KAMv':
        raise ValueError('KAMv v1 decoder unavailable; this is not an LzH2 movie')
    else:
        with Image.open(io.BytesIO(data)) as image:
            info = {'format':image.format, 'timed':bool(getattr(image, 'is_animated', False)),
                    'loop':image.info.get('loop',0 if image.format == 'FLI' else -1)}
            for frame in ImageSequence.Iterator(image):
                save(frame, frame.info.get('duration', image.info.get('duration', 0)))
            # FLI/FLC use Pillow's native frame durations, as do GIF files.
            if info['timed']:
                durations = [d or 100 for d in durations]
    info.update(frames=frames, durations=durations)
    cache.parent.mkdir(exist_ok=True)
    temporary = cache.with_suffix('.tmp')
    temporary.write_text(json.dumps(info))
    temporary.replace(cache)
    return info


def assemble_frames(media, options, output):
    cols, rows = options.get('h', 1), options.get('v', 1)
    if not 1 <= cols <= 16 or not 1 <= rows <= 16:
        raise ValueError('Invalid texture tile dimensions')
    count = cols * rows
    if len(media['frames']) < count:
        raise ValueError('Incomplete native texture tile group')
    if count == 1:
        return media['frames']
    result = []
    for offset in range(0, len(media['frames']) - count + 1, count):
        urls = media['frames'][offset:offset + count]
        digest = hashlib.sha256((str((cols, rows)) + '|'.join(urls)).encode()).hexdigest()[:24]
        relative = f'textures/{digest}-tiles.png'
        if not (output / relative).exists():
            with Image.open(output / urls[0].removeprefix('/imported/')) as first:
                width, height = first.size
            if width * height * count > MAX_PIXELS:
                raise ValueError('Assembled texture exceeds pixel limit')
            image = Image.new('RGBA', (cols * width, rows * height))
            for i, url in enumerate(urls):
                with Image.open(output / url.removeprefix('/imported/')) as tile:
                    if tile.size != (width,height):
                        raise ValueError('Native tile dimensions do not match')
                    image.paste(tile, ((i % cols) * width, (i // cols) * height))
            image.save(output / relative)
        result.append('/imported/' + relative)
    return result
