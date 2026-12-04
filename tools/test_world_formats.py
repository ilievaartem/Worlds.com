"""Whole-catalogue format regressions and strict binary geometry fixtures."""
import io
import math
from pathlib import Path
import struct
import tempfile
import unittest
import zipfile
from catalog import namespace_graph
from import_catalog import mount_extra
from import_world import Importer, normalize_transform
from persister import Persister
from rwg import convert_rwg
from rwx import convert_rwx


def string(value):
    raw = value.encode()
    return b'\x00' + struct.pack('>H', len(raw)) + raw


class WorldFormatTests(unittest.TestCase):
    def test_restored_penguin_has_its_full_body_and_transparent_background(self):
        import json
        from PIL import Image
        path=Path('/app/public/imported/world.json')
        if not path.exists():
            self.skipTest('Original resources are not imported')
        avatar=next(a for a in json.loads(path.read_text())['avatars'] if a['id']=='penguin')
        with Image.open(Path('/app/public') / avatar['url'].lstrip('/')) as image:
            self.assertEqual(image.size,(110,175))
            self.assertAlmostEqual(avatar['aspect'],110/175)
            self.assertEqual(image.convert('RGBA').getpixel((0,0))[3],0)

    def test_native_padding_is_normalized_and_corrupt_surfaces_are_hidden(self):
        matrix = [1, 0, 0, float('nan'), 0, 1, 0, float('inf'), 0, 0, 1, 0, 5, 6, 7, 1]
        good = {'matrix': matrix[:], 'scale': [1, 1, 1], 'flags': 3}
        self.assertTrue(normalize_transform(good))
        self.assertEqual(good['matrix'][12:15], [5, 6, 7])
        bad = {'matrix': matrix[:], 'scale': [1, 1, float('nan')], 'flags': 3}
        self.assertFalse(normalize_transform(bad))
        self.assertTrue(bad['invalidTransform'])
        self.assertEqual(bad['flags'], 0)
        self.assertTrue(all(math.isfinite(value) for value in bad['matrix']))

    def test_text_model_transform_stack_preserves_native_coordinates(self):
        model = convert_rwx('''ClumpBegin
Translate 10 20 30
Rotate 0 0 1 90
Scale 2 3 4
Vertex 1 0 0
Vertex 0 1 0
Vertex 0 0 1
Triangle 1 2 3
ClumpEnd''', lambda _: None)
        expected = [10, 22, 30, 7, 20, 30, 10, 20, 34]
        for actual, value in zip(model['batches'][0]['positions'], expected):
            self.assertAlmostEqual(actual, value)

    def test_video_wall_action_layouts_consume_complete_stream(self):
        for kind, body in [('VideoControlAction', struct.pack('>4i', 1, 0, 2, 3)),
                           ('ParallelAction', struct.pack('>4i', 2, 0, 0, -1))]:
            data = string('PERSISTER Worlds, Inc.') + struct.pack('>3i', 7, 1, 1) + string('NET.worlds.scape.' + kind) + body + string('END PERSISTER')
            graph = Persister(data).parse()
            self.assertEqual(graph['objects'][1]['type'], kind)

    def test_new_references_are_namespaced_but_sliding_door_direction_is_a_value(self):
        graph = {'root': 1, 'objects': {
            1: {'id': 1, 'type': 'SlidingDoorAction', 'direction': 2, 'open': 2, 'close': 3},
            2: {'id': 2, 'type': 'RollBehavior', 'direction': 3},
            3: {'id': 3, 'type': 'Point3', 'xyz': [1, 2, 3]}}}
        objects = namespace_graph(graph, 1_000_000_000)['objects']
        self.assertEqual(objects[1_000_000_001]['direction'], 2)
        self.assertEqual(objects[1_000_000_001]['open'], 1_000_000_002)
        self.assertEqual(objects[1_000_000_002]['direction'], 1_000_000_003)

    def test_extra_worlds_are_mounted_without_extracting_or_escaping(self):
        inner, outer = io.BytesIO(), io.BytesIO()
        with zipfile.ZipFile(inner, 'w') as archive:
            archive.writestr('extra/Test/test.world', b'world')
            archive.writestr('extra/../../escape.world', b'escape')
        with zipfile.ZipFile(outer, 'w') as archive:
            archive.writestr('worldplayer.exe/extra.zip', inner.getvalue())
        with zipfile.ZipFile(outer) as archive, tempfile.TemporaryDirectory() as directory:
            importer = Importer(archive, Path(directory))
            mount_extra(importer)
            self.assertEqual(importer.read('worldplayer.exe/Extra/Test/test.world'), b'world')
            self.assertFalse(any('escape' in name for name in importer.names))
            self.assertFalse(list(Path(directory).rglob('*.world')))

    def test_original_binary_rwg_is_finite_and_truncated_chunks_fail(self):
        path = Path('/input/client.zip')
        if not path.exists():
            self.skipTest('Original archive is not mounted')
        with zipfile.ZipFile(path) as archive:
            venus = archive.read('worldplayer.exe/AnimalHouse/tex/venus.rwg')
            table = archive.read('worldplayer.exe/AnimalHouse/tex/table.rwg')
        for source in (venus, table):
            model = convert_rwg(source, lambda _: None)
            self.assertTrue(model['batches'])
            self.assertGreater(sum(len(b['positions']) for b in model['batches']), 9000)
            self.assertTrue(all(math.isfinite(x) and abs(x) < 1000 for b in model['batches'] for x in b['positions']))
            with self.assertRaisesRegex(ValueError, 'bounds'):
                convert_rwg(source[:-1], lambda _: None)


if __name__ == '__main__':
    unittest.main()
