"""Bounded, data-only readers for the original Worlds articulated avatar assets.

BOD v1 stores a tagged clump tree, 24-bit floats, quantized coordinate planes
and a bit-packed triangle stream. No native libraries or legacy code execute.
"""
import math
import struct


class Reader:
    def __init__(self, data):
        self.data, self.pos = data, 0

    def take(self, n):
        if n < 0 or self.pos + n > len(self.data):
            raise ValueError(f'Truncated avatar asset at {self.pos}')
        value = self.data[self.pos:self.pos + n]
        self.pos += n
        return value

    def u8(self):
        return self.take(1)[0]

    def u16(self):
        return int.from_bytes(self.take(2), 'little')

    def f24(self):
        value = struct.unpack('<f', b'\0' + self.take(3))[0]
        if not math.isfinite(value) or abs(value) > 1e7:
            raise ValueError('Invalid avatar float')
        return value


def read_bod(data):
    reader = Reader(data)
    if reader.u8() != 1:
        raise ValueError('Unsupported BOD version (expected 1)')
    count = reader.u8()
    if not 1 <= count <= 99:
        raise ValueError('Invalid BOD part count')
    index = [(reader.u8(), reader.u16()) for _ in range(count)]
    start = reader.pos
    if len({tag for tag, _ in index}) != count or any(offset >= len(data) - start for _, offset in index):
        raise ValueError('Invalid BOD part index')
    nodes = []

    def clump(parent, depth):
        if depth > 64 or len(nodes) > 512:
            raise ValueError('BOD hierarchy limit exceeded')
        offset = reader.pos - start
        tag, flags = reader.u8(), reader.u8()
        position = [reader.f24() if flags & bit else 0 for bit in (64, 32, 16)]
        node = {'tag': tag & 127, 'parent': parent, 'position': position, 'batches': [], 'offset': offset, 'attachment': bool(tag & 128)}
        idx = len(nodes)
        nodes.append(node)
        if tag & 128:
            return idx
        color = [reader.u8() / 255 for _ in range(3)]
        size = reader.u16()
        if size > 20000:
            raise ValueError('BOD vertex limit exceeded')
        vertices, uvs = [], []
        if size:
            textured = bool(flags & 128)
            vmin, vmax = (reader.f24(), reader.f24()) if textured else (0, 1)
            ymin, ymax, zmin, zmax, xmin, xmax = [reader.f24() for _ in range(6)]
            umin, umax = (reader.f24(), reader.f24()) if textured else (0, 1)
            axes = [reader.take(size) for _ in range(3)]
            ubytes = reader.take(size) if textured and not flags & 2 else None
            vbytes = reader.take(size) if textured and not flags & 8 and not flags & 4 else None
            for i in range(size):
                vertices.append([lo + (hi - lo) * axes[j][i] / 255
                                 for j, (lo, hi) in enumerate(((xmin, xmax), (ymin, ymax), (zmin, zmax)))])
                u = ubytes[i] / 255 if ubytes is not None else axes[0][i] / 255
                v = vbytes[i] / 255 if vbytes is not None else (axes[2][i] / 255 if flags & 8 else 1 - axes[1][i] / 255)
                uvs.append([max(0, umin + (umax - umin) * u), max(0, vmin + (vmax - vmin) * v)])
        triangles = reader.u16()
        if triangles > 40000 or triangles and size < 3:
            raise ValueError('Invalid BOD triangle count')
        faces = [[0, 1, 2]] if triangles else []
        max_vertex, bit = 2, 0

        def bits(limit):
            nonlocal bit
            value, power = 0, 1
            while power < limit:
                if reader.pos >= len(data):
                    raise ValueError('Truncated BOD triangle stream')
                if data[reader.pos] & (1 << bit):
                    value += power
                bit += 1
                if bit == 8:
                    bit = 0
                    reader.pos += 1
                power *= 2
            return value

        attempts = 0
        while len(faces) < triangles:
            attempts += 1
            if attempts > triangles + size + 8:
                raise ValueError('Invalid BOD triangle stream')
            a = max_vertex + bits(2)
            limit = max_vertex + 4
            b = (max_vertex - bits(limit)) % limit
            if a == b:
                max_vertex += 1
                continue
            c = (max_vertex - bits(limit)) % limit
            if any(v < 0 or v >= size for v in (a, b, c)):
                raise ValueError('Invalid BOD vertex reference')
            faces.append([a, b, c])
            max_vertex = max(max_vertex, a, b, c)
        if bit:
            reader.pos += 1
        node['batches'] = [{'positions': [v for face in faces for i in face for v in vertices[i]],
                            'uvs': [v for face in faces for i in face for v in uvs[i]],
                            'color': color, 'texture': None, 'opacity': 1, 'doubleSided': False}] if faces else []
        children = reader.u8()
        for _ in range(children):
            clump(idx, depth + 1)
        return idx

    parents = {2: 1, 3: 2, 4: 3, 6: 2, 7: 6, 8: 7, 11: 2, 12: 11, 13: 12,
               15: 1, 16: 15, 17: 16, 19: 1, 20: 19, 21: 20, 24: 1}
    roots = {}
    for i, (tag, offset) in enumerate(index):
        reader.pos = start + offset
        roots[tag] = clump(None, 0)
        end = start + index[i + 1][1] if i + 1 < count else len(data)
        if reader.pos != end:
            raise ValueError(f'Unconsumed BOD part bytes: {end - reader.pos}')
    for tag, idx in roots.items():
        nodes[idx]['parent'] = roots.get(parents.get(tag))
    parsed_index = {(n['tag'], n['offset']) for n in nodes}
    if not set(index).issubset(parsed_index):
        raise ValueError('BOD part index does not match hierarchy')
    for node in nodes:
        del node['offset']
    # A part embeds empty tagged attachment points for the next part. Those
    # points carry its joint offset; the indexed geometry record usually has
    # zero translation. Merge them rather than creating duplicate bones.
    for tag, idx in roots.items():
        attachment = next((n for n in nodes if n['attachment'] and n['tag'] == tag), None)
        if attachment:
            nodes[idx]['position'] = [a + b for a, b in zip(nodes[idx]['position'], attachment['position'])]
            nodes[idx]['parent'] = attachment['parent']
    keep = [i for i,n in enumerate(nodes) if not n['attachment']]
    remap = {old: new for new, old in enumerate(keep)}
    result = []
    for i in keep:
        node = nodes[i]
        node['parent'] = remap.get(node['parent'])
        del node['attachment']
        result.append(node)
    for i in range(len(result)):
        seen, current = set(), i
        while current is not None:
            if current in seen:
                raise ValueError('Cyclic BOD attachment hierarchy')
            seen.add(current)
            current = result[current]['parent']
    return {'nodes': result}


def read_seq(data):
    """Read original big-endian SEQ 0x7f7f7f79/7a and compressed SEQ v1.

    Quaternions are exported as x,y,z,w; their original key times are retained.
    The compressed deltas use the client's quadratic quantization tables.
    """
    r = Reader(data)

    def unpack(fmt):
        return struct.unpack(fmt, r.take(struct.calcsize(fmt)))

    def text(compressed):
        size = r.u8() if compressed else int.from_bytes(r.take(2), 'big')
        if size > 255:
            raise ValueError('SEQ name limit exceeded')
        return r.take(size).rstrip(b'\0').decode('ascii')

    def quaternion(values):
        w, x, y, z = values
        norm = math.sqrt(sum(v * v for v in values))
        if not .25 < norm < 4 or not all(math.isfinite(v) for v in values):
            raise ValueError('Invalid SEQ quaternion')
        return [v / norm for v in (x, y, z, w)]

    tracks, globals_ = [], []
    if data[:4] in (b'\x7f\x7f\x7f\x7a', b'\x7f\x7f\x7f\x79'):
        r.take(4)
        frames, bones = unpack('>HI')
        if not 0 < frames <= 20000 or bones > 128:
            raise ValueError('SEQ frame/joint limit exceeded')
        figure, root = text(False), text(False)

        def channel():
            size, count = unpack('>II')
            if size not in (4, 16) or count > 20000:
                raise ValueError('Unsupported SEQ channel')
            times, values = [], []
            for _ in range(count):
                frame = unpack('>I')[0]
                v = unpack('>f' if size == 4 else '>ffff')
                if frame > frames + 1 or times and (frame - 1) / 30 <= times[-1]:
                    raise ValueError('Invalid SEQ key time')
                times.append(max(0, frame - 1) / 30)
                values.extend(quaternion(v) if size == 16 else v)
            return {'times': times, 'values': values, 'size': size}

        for _ in range(bones):
            name = text(False)
            tracks.append({'joint': name.lower(), **channel()})
        if r.pos < len(data):
            count = unpack('>I')[0]
            if count > 9:
                raise ValueError('Unsupported SEQ global channels')
            globals_ = [channel() for _ in range(count)]
    else:
        if r.u8() != 1:
            raise ValueError('Unsupported compressed SEQ version')
        bones, figure = r.u8(), text(True)
        count = r.u16()
        if not 0 < bones <= 128 or not 1 <= count <= 20000:
            raise ValueError('SEQ frame/joint limit exceeded')
        deltas = r.take(count)
        frames = sum(deltas)
        if not 0 < frames <= 20000:
            raise ValueError('SEQ duration limit exceeded')
        times, frame = [], 0
        for delta in deltas:
            frame += delta
            times.append(max(0, frame - 1) / 30)
        if any(b <= a for a, b in zip(times, times[1:])):
            raise ValueError('Invalid compressed SEQ key time')

        def step(value, scalar=False):
            sign = 128 if scalar else 32
            n = value & (sign - 1)
            v = .0025 * n + (.0001035 if scalar else .001938) * n * (n + 1)
            v = struct.unpack('<f', struct.pack('<f', round(v, 6)))[0]
            return -v if value & sign else v

        def channel(scalar=False):
            current = list(unpack('<f' if scalar else '<ffff'))
            values = current[:] if scalar else quaternion(current)
            for _ in range(1, count):
                if scalar:
                    delta = [step(r.u8(), True)]
                else:
                    a, b, c = r.take(3)
                    delta = [step(a >> 2), step((a & 3) * 16 + (b >> 4)),
                             step((b & 15) * 4 + (c >> 6)), step(c & 63)]
                current = [struct.unpack('<f', struct.pack('<f', v + change))[0] for v, change in zip(current, delta)]
                values.extend(current if scalar else quaternion(current))
            if not all(math.isfinite(v) and abs(v) < 1e7 for v in values):
                raise ValueError('Invalid SEQ channel values')
            return {'times': times, 'values': values, 'size': 4 if scalar else 16}

        for _ in range(bones):
            tracks.append({'joint': text(True).lower(), **channel()})
        root = tracks[0]['joint']
        globals_count = r.u8()
        if globals_count > 4:
            raise ValueError('Unsupported compressed SEQ global channels')
        globals_ = [channel(i < 3) for i in range(globals_count)]
    if r.pos != len(data):
        raise ValueError('Unconsumed SEQ data')
    if any(not math.isfinite(v) or abs(v) > 1e7 for track in tracks + globals_ for v in track['values']):
        raise ValueError('Invalid SEQ channel values')
    return {'figure': figure, 'root': root, 'duration': max(1 / 30, (frames - 1) / 30),
            'tracks': tracks, 'globals': globals_}
