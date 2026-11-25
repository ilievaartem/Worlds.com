"""Format tests plus regression checks against the user's read-only archive."""
import json
import math
import os
from pathlib import Path
import struct
import unittest
import zipfile

from persister import FormatError, Persister
from rwx import convert_rwx
from lzh2 import sequential_lzh2


def string(value):
    raw = value.encode('utf-8')
    return b'\x00' + struct.pack('>H', len(raw)) + raw


def header():
    return string('PERSISTER Worlds, Inc.') + struct.pack('>i', 7)


class FormatTests(unittest.TestCase):
    def test_bad_indexed_mov_bounds_are_rejected(self):
        data = bytearray(40)
        data[:4] = b'LzH2'
        struct.pack_into('<H', data, 4, 0x8082)
        struct.pack_into('<IH', data, 34, 1000, 100)
        with self.assertRaisesRegex(ValueError, 'frame bounds'):
            sequential_lzh2(bytes(data))
    def test_header_and_bounds(self):
        with self.assertRaises(FormatError):
            Persister(b'\x00\x00\x40short')
        with self.assertRaises(FormatError):
            Persister(string('Not a Worlds file') + struct.pack('>i', 7))

    def test_unknown_class_fails_instead_of_skipping(self):
        data = header() + struct.pack('>ii', 100, 200) + string('example.Unknown')
        with self.assertRaisesRegex(FormatError, 'Unsupported class Unknown'):
            Persister(data).parse()

    def test_modified_utf8_nul_and_surrogate_pair(self):
        reader = Persister(header())
        raw = b'hello\xc0\x80\xed\xa0\xbd\xed\xb8\x80'
        reader.data += b'\x00' + struct.pack('>H', len(raw)) + raw
        self.assertEqual(reader.string(), 'hello\x00😀')

    def test_rwx_hierarchy_transform_and_material(self):
        text = '''ModelBegin
TransformBegin
Transform 1 0 0 0 0 1 0 0 0 0 1 0 10 20 30 1
ClumpBegin
Vertex 0 0 0 UV 0 0
Vertex 1 0 0 UV 1 0
Vertex 0 1 0 UV 0 1
Color 1 0 0
Texture test.cmp
Triangle 1 2 3
ClumpEnd
TransformEnd
ModelEnd'''
        value = convert_rwx(text, lambda name: '/test.png')
        batch = value['batches'][0]
        self.assertEqual(batch['positions'], [10, 20, 30, 11, 20, 30, 10, 21, 30])
        self.assertEqual(batch['texture'], '/test.png')
        self.assertEqual(batch['uvs'], [0, 0, 1, 0, 0, 1])
        self.assertFalse(value['unsupportedCommands'])

    def test_rwx_invalid_indices_are_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Invalid vertex reference'):
            convert_rwx('ClumpBegin\nVertex 0 0 0\nTriangle 1 2 3\nClumpEnd', lambda n: None)


@unittest.skipUnless(Path('/input/client.zip').exists(), 'Run in the importer Docker service for archive checks')
class ArchiveRegressionTests(unittest.TestCase):
    def test_indexed_penguin_mov_preserves_compressed_payload(self):
        with zipfile.ZipFile('/input/client.zip') as archive:
            data = archive.read('worldplayer.exe/AvatarGallery/tex/penguinm.mov')
            converted = sequential_lzh2(data)
            header = 34 + struct.unpack_from('<H', data, 28)[0]
            offset, size = struct.unpack_from('<IH', data, header)
            self.assertEqual(converted[header:], data[offset:])
            self.assertEqual(struct.unpack_from('<H', converted, 30)[0], size)
            self.assertEqual(struct.unpack_from('<H', converted, 4)[0] & 0x80, 0)
    def test_original_worlds_are_consumed_exactly(self):
        with zipfile.ZipFile('/input/client.zip') as archive:
            for name, expected in [('NewWorld.world', 20), ('GroundZero14/groundzero.world', 1573), ('GroundZero/groundzero.world', 2382)]:
                with self.subTest(world=name):
                    data = archive.read('worldplayer.exe/' + name)
                    reader = Persister(data)
                    graph = reader.parse()
                    self.assertEqual(len(graph['objects']), expected)
                    self.assertEqual(reader.pos, len(data))
                    for obj in graph['objects'].values():
                        for child in obj.get('children', []):
                            self.assertIn(child, graph['objects'])
                        for key in ('matrix', 'xyz'):
                            self.assertTrue(all(math.isfinite(v) for v in obj.get(key, [])))

    def test_saved_reception_spawn_is_preserved(self):
        with zipfile.ZipFile('/input/client.zip') as archive:
            graph = Persister(archive.read('worldplayer.exe/GroundZero/groundzero.world')).parse()
            objects = graph['objects']
            room = next(o for o in objects.values() if o['type'] == 'Room' and o.get('name') == 'Reception')
            self.assertEqual(objects[room['spawn']]['xyz'], [3584, 1056, 520])
            self.assertEqual(room['angle'], 269)

    def test_truncated_worlds_fail(self):
        with zipfile.ZipFile('/input/client.zip') as archive:
            data = archive.read('worldplayer.exe/NewWorld.world')
            for length in (35, 100, 500, len(data) - 1):
                with self.subTest(length=length):
                    with self.assertRaises((FormatError, UnicodeError)):
                        Persister(data[:length]).parse()


if __name__ == '__main__':
    unittest.main(verbosity=2)
