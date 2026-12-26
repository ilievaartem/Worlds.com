"""Format tests plus regression checks against the user's read-only archive."""
import json
import io
import math
import os
from pathlib import Path
import struct
import unittest
import zipfile
import tempfile

from persister import FormatError, Persister
from rwx import convert_rwx
from lzh2 import sequential_lzh2
from catalog import resolve_world, namespace_graph
from import_world import Importer


def string(value):
    raw = value.encode('utf-8')
    return b'\x00' + struct.pack('>H', len(raw)) + raw


def header():
    return string('PERSISTER Worlds, Inc.') + struct.pack('>i', 7)


class FormatTests(unittest.TestCase):
    def test_legacy_animation_zero_and_sequence_negative_loop_rules_are_preserved(self):
        def action(kind, version, body):
            # One standalone persisted action; Action layout 0 has no fields.
            return header() + struct.pack('>ii', 1, 1) + string('NET.worlds.scape.' + kind) + struct.pack('>ii', version, 0) + body + string('END PERSISTER')
        old = Persister(action('AnimateAction', 2, struct.pack('>ii', 1000, 0) + string('one.cmp two.cmp'))).parse()['objects'][1]
        self.assertTrue(old['infinite'])
        modern = Persister(action('AnimateAction', 3, b'\x00' + struct.pack('>ii', 1000, 0) + string('one.cmp two.cmp'))).parse()['objects'][1]
        self.assertFalse(modern['infinite'])
        sequence = Persister(action('SequenceAction', 1, struct.pack('>ii', 0, -2))).parse()['objects'][1]
        self.assertTrue(sequence['infinite'])
        self.assertEqual(sequence['loopCount'], 2)

    def test_archived_distribution_textures_only_use_local_assets(self):
        source=io.BytesIO()
        with zipfile.ZipFile(source,'w') as archive:
            archive.writestr('worldplayer.exe/GroundZero/dtex/vendside2.cmp',b'vend')
            archive.writestr('worldplayer.exe/PolyGram/tex/hhatwl1.cmp',b'panel')
        with zipfile.ZipFile(source) as archive, tempfile.TemporaryDirectory() as directory:
            importer=Importer(archive,Path(directory))
            base='worldplayer.exe/Nbn'
            url='http://www-static.us.worlds.net/3DCDup/GroundZero/dtex/vendside2.cmp'
            self.assertEqual(importer.read(importer.resolve(url,base)),b'vend')
            self.assertEqual(importer.read(importer.resolve('tex/hhatwl1.cmp',base)),b'panel')
            self.assertIsNone(importer.resolve(url.replace('www-static.us.worlds.net','elsewhere.invalid'),base))

    def test_nested_content_is_read_in_place_and_cannot_escape_its_world(self):
        inner = io.BytesIO()
        with zipfile.ZipFile(inner, 'w') as bundle:
            bundle.writestr('tex/missing.cmp', b'nested resource')
            bundle.writestr('tex/existing.cmp', b'shadowed')
            bundle.writestr('../outside.txt', b'escape')
        outer = io.BytesIO()
        with zipfile.ZipFile(outer, 'w') as archive:
            archive.writestr('worldplayer.exe/Test/content.zip', inner.getvalue())
            archive.writestr('worldplayer.exe/Test/tex/existing.cmp', b'original resource')
        with zipfile.ZipFile(outer) as archive, tempfile.TemporaryDirectory() as directory:
            importer = Importer(archive, Path(directory))
            importer.mount_content('worldplayer.exe/Test')
            self.assertEqual(importer.read('worldplayer.exe/Test/tex/missing.cmp'), b'nested resource')
            self.assertEqual(importer.read('worldplayer.exe/Test/tex/existing.cmp'), b'original resource')
            self.assertIsNone(importer.resolve('home:outside.txt', 'worldplayer.exe/Test'))
            self.assertFalse(list(Path(directory).rglob('*.cmp')))
        
    def test_local_world_resolution_is_case_insensitive_and_rejects_external_paths(self):
        paths = ['GroundZero/groundzero.world', 'AvatarGallery/avatar.world', 'City/city.world']
        self.assertEqual(resolve_world('rel:home:/avatargallery/avatar.world', paths[0], paths), paths[1])
        self.assertEqual(resolve_world('../City/city.world', paths[0], paths), paths[2])
        for invalid in ['https://example.com/City/city.world', 'file:C:/City/city.world', 'home:../../City/city.world']:
            self.assertIsNone(resolve_world(invalid, paths[0], paths))

    def test_world_namespaces_remap_references_without_changing_coordinates_or_values(self):
        graph = {'root': 1, 'objects': {1: {'id': 1, 'type': 'World', 'rooms': 2}, 2: {'id': 2, 'type': 'Hashtable', 'entries': [['Reception', 3]]},
            3: {'id': 3, 'type': 'Room', 'spawn': 4, 'actions': [5], 'matrix': [1,2,3], 'target': 4},
            4: {'id': 4, 'type': 'Point3', 'xyz': [1,2,3]}, 5: {'id': 5, 'type': 'SetFloatAction', 'value': 3, 'target': 3}}}
        result = namespace_graph(graph, 1000)
        self.assertEqual(result['root'], 1001)
        self.assertEqual(result['objects'][1002]['entries'], [['Reception', 1003]])
        self.assertEqual(result['objects'][1003]['spawn'], 1004)
        self.assertEqual(result['objects'][1003]['actions'], [1005])
        self.assertEqual(result['objects'][1004]['xyz'], [1,2,3])
        self.assertEqual(result['objects'][1005]['value'], 3)
        self.assertEqual(graph['objects'][3]['spawn'], 4)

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

    def test_rwx_explicit_double_sided_material_does_not_change_other_faces(self):
        value = convert_rwx('ClumpBegin\nVertex 0 0 0\nVertex 1 0 0\nVertex 0 1 0\nTriangle 1 2 3\nMaterialModes Double\nTriangle 1 3 2\nClumpEnd', lambda n: None)
        self.assertEqual([b['doubleSided'] for b in value['batches']], [False, True])


@unittest.skipUnless(Path('/input/client.zip').exists(), 'Run in the importer Docker service for archive checks')
class ArchiveRegressionTests(unittest.TestCase):
    def test_extended_original_world_streams_are_consumed_exactly(self):
        with zipfile.ZipFile('/input/client.zip') as archive:
            for world in ['AvatarGallery/avatar.world', 'AnimalHouse/AnimalHouse.world', 'WorldsChat/hub22.world', 'DressingRoom/dressingroom.world', 'BowieWorld/bowieworld.world']:
                with self.subTest(world=world):
                    data = archive.read('worldplayer.exe/' + world)
                    reader = Persister(data)
                    graph = reader.parse()
                    self.assertEqual(reader.pos, len(data))
                    self.assertEqual(graph['objects'][graph['root']]['type'], 'World')

    def test_catalogue_has_unique_rooms_valid_references_and_real_audio(self):
        data = json.loads(Path('/app/public/imported/world.json').read_text())
        self.assertEqual(len(data['catalog']), 619)
        self.assertGreaterEqual(len(data['worlds']), 594)
        self.assertGreaterEqual(len(data['rooms']), 4903)
        self.assertLess(Path('/app/public/imported/world.json').stat().st_size, 3_000_000)
        self.assertTrue(all(o.get('sourceWorldId') == 'GroundZero/groundzero.world' for o in data['graph']['objects'].values()))
        ids = [r['id'] for r in data['rooms']]
        self.assertEqual(len(ids), len(set(ids)))
        for obj in data['graph']['objects'].values():
            for ref in obj.get('children', []):
                self.assertIn(str(ref), data['graph']['objects'])
        gallery = next(w for w in data['worlds'] if w['id'] == 'AvatarGallery/avatar.world')
        packet = json.loads((Path('/app/public') / gallery['assetUrl'].lstrip('/')).read_text())
        midi = next(t for t in packet['audioTracks'] if t['id'].lower().endswith('.mid'))
        self.assertEqual((Path('/app/public') / midi['url'].lstrip('/')).read_bytes()[:4], b'RIFF')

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
