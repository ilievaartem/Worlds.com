"""Bounded reader for RenderWare 1 static chunked RWG geometry (big endian).

No native libraries are loaded. Unsupported extensions stay visible in the report.
"""
import math
import struct
from rwx import IDENTITY, multiply, transform


def chunks(data):
    position = 0
    while position < len(data):
        if position + 8 > len(data):
            raise ValueError('Truncated RWG chunk header')
        tag, size = struct.unpack_from('>4sI', data, position)
        end = position + 8 + size
        if end > len(data):
            raise ValueError('RWG chunk exceeds parent bounds')
        yield tag, data[position + 8:end]
        position = end


def array(data):
    if len(data) < 20 or data[:8] != b'STRT\x00\x00\x00\x0c':
        raise ValueError('Invalid RWG array header')
    count, stride, flags = struct.unpack_from('>3I', data, 8)
    if count > 1_000_000 or stride > 256:
        raise ValueError('RWG array exceeds limits')
    return count, stride, flags, data[20:]


def convert_rwg(data, texture_resolver):
    batches, unsupported = {}, set()

    def visit(data, parent, materials, depth=0):
        if depth > 64:
            raise ValueError('RWG nesting exceeds limit')
        parts = list(chunks(data))
        material_part = next((body for tag, body in parts if tag == b'MALT'), None)
        if material_part is not None:
            count, stride, _, records = array(material_part)
            if stride != 40 or len(records) != count * stride:
                raise ValueError('Unsupported RWG material layout')
            materials = []
            for i in range(count):
                rgba = struct.unpack_from('>4f', records, i * stride + 12)
                if not all(math.isfinite(v) and 0 <= v <= 1 for v in rgba):
                    raise ValueError('Invalid RWG material colour')
                materials.append(rgba)
        for tag, body in parts:
            if tag == b'TELT' and array(body)[0]:
                unsupported.add('rwg-texture-bindings')
            if tag == b'ATOM':
                atom = list(chunks(body))
                matrices = [b for t, b in atom if t == b'MATX']
                matrix = IDENTITY[:]
                if matrices:
                    if len(matrices[0]) != 72 or matrices[0][:4] != b'STRT':
                        raise ValueError('Unsupported RWG matrix')
                    matrix = list(struct.unpack_from('>16f', matrices[0], 8))
                    for j in (3, 7, 11):
                        matrix[j] = 0
                    matrix[15] = 1
                matrix = multiply(parent, matrix)
                vl = next((b for t, b in atom if t == b'VLST'), None)
                pl = next((b for t, b in atom if t == b'PLST'), None)
                if vl is not None and pl is not None:
                    count, stride, _, vertices = array(vl)
                    if stride != 44 or len(vertices) != count * stride:
                        raise ValueError('Unsupported RWG vertex layout')
                    points = [struct.unpack_from('>3f', vertices, i * stride) for i in range(count)]
                    n, stride, _, polygons = array(pl)
                    if stride not in (32, 36):
                        raise ValueError('Unsupported RWG polygon layout')
                    p = 0
                    for _ in range(n):
                        if p + 8 > len(polygons):
                            raise ValueError('Truncated RWG polygon')
                        material, size = struct.unpack_from('>2I', polygons, p)
                        end = p + stride + 4 * size
                        if size < 3 or size > 4096 or end > len(polygons):
                            raise ValueError('Invalid RWG polygon bounds')
                        indices = struct.unpack_from(f'>{size}I', polygons, p + 8)
                        if any(index < 1 or index > count for index in indices):
                            raise ValueError('Invalid RWG vertex reference')
                        rgba = materials[material - 1] if 1 <= material <= len(materials) else (1, 1, 1, 1)
                        batch = batches.setdefault(rgba, {'texture': None, 'color': list(rgba[:3]), 'opacity': rgba[3], 'doubleSided': False, 'positions': [], 'uvs': []})
                        for k in range(1, size - 1):
                            for index in (indices[0], indices[k], indices[k + 1]):
                                xyz = transform(matrix, points[index - 1])
                                if not all(math.isfinite(v) and abs(v) < 1e9 for v in xyz):
                                    raise ValueError('Invalid RWG position')
                                batch['positions'].extend(xyz)
                                batch['uvs'].extend([0, 0])
                        p = end
                    if p != len(polygons):
                        raise ValueError('Unexpected trailing RWG polygon bytes')
                for t, b in atom:
                    if t == b'CLUM':
                        visit(b, matrix, materials, depth + 1)
            elif tag == b'CLUM':
                visit(body, parent, materials, depth + 1)
            elif tag not in (b'ZZZ[', b'RALT', b'TELT', b'MALT', b'STRT'):
                unsupported.add('rwg-' + tag.decode('ascii', errors='replace'))
    visit(data, IDENTITY, [])
    return {'batches': list(batches.values()), 'unsupportedCommands': sorted(unsupported)}
