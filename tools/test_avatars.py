"""Numeric format regressions and assertions against the supplied archive."""
import json
import math
import struct
import unittest
import zipfile
from pathlib import Path
from avatar_formats import read_bod, read_seq


def f24(value):
    return struct.pack('<f', value)[1:]


class AvatarFormats(unittest.TestCase):
    def test_bod_quantized_coordinates_and_triangle_indices(self):
        # A single original-layout part with a real triangle, not a mirrored
        # copy of the converter's output or a WebGL screenshot-only assertion.
        data = bytes([1,1,1,0,0,1,0,255,255,255]) + struct.pack('<H',3)
        data += b''.join(f24(v) for v in [0,1,0,1,0,1])
        data += bytes([0,255,0, 0,0,255, 0,0,0]) + struct.pack('<H',1) + b'\0'
        nodes = read_bod(data)['nodes']
        self.assertEqual(len(nodes),1)
        self.assertEqual(nodes[0]['batches'][0]['positions'],[0,0,0,1,0,0,0,1,0])
        for size in range(len(data)):
            with self.assertRaises(ValueError):
                read_bod(data[:size])
        with self.assertRaisesRegex(ValueError,'Cyclic'):
            read_bod(data[:-1]+bytes([1,129,0]))

    def test_seq_signed_quaternion_delta_and_original_timing(self):
        name = b'\x06pelvis'
        data = bytes([1,1]) + name + struct.pack('<H',2) + b'\x01\x03' + name
        data += struct.pack('<ffff',1,0,0,0) + bytes([0,16,0]) + b'\0'
        clip = read_seq(data)
        self.assertEqual(clip['tracks'][0]['times'],[0,.1])
        q = clip['tracks'][0]['values'][4:]
        self.assertAlmostEqual(q[0],.006376 / math.sqrt(1+.006376**2),places=7)
        self.assertAlmostEqual(sum(v*v for v in q),1)
        for size in range(len(data)):
            with self.assertRaises(ValueError):
                read_seq(data[:size])

    def test_real_archive_has_six_complete_rigs_and_56_readable_sequences(self):
        with zipfile.ZipFile('/input/client.zip') as archive:
            models = [n for n in archive.namelist() if n.endswith('.bod')]
            self.assertEqual(len(models),6)
            for name in models:
                nodes = read_bod(archive.read(name))['nodes']
                tags = [n['tag'] for n in nodes if n['tag'] in {1,2,3,4,6,7,8,11,12,13,15,16,17,19,20,21}]
                self.assertEqual(len(tags),16)
                self.assertEqual(len(set(tags)),16,'Attachment points must not become duplicate bones')
                self.assertGreater(sum(len(b['positions']) for n in nodes for b in n['batches']),1000)
                for n in nodes:
                    if n['parent'] is not None:
                        self.assertNotEqual(nodes[n['parent']]['tag'],n['tag'])
            readable, unsupported = 0, []
            for name in archive.namelist():
                if not name.endswith('.seq'): continue
                try:
                    clip = read_seq(archive.read(name)); readable += 1
                    for track in clip['tracks']:
                        self.assertEqual(len(track['values']),len(track['times'])*4)
                except ValueError:
                    unsupported.append(name)
            self.assertEqual(readable,56)
            self.assertEqual(len(unsupported),0)

    def test_exported_resources_keep_original_models_and_compatible_wardrobe_groups(self):
        manifest = json.loads(Path('public/imported/world.json').read_text())
        avatars = [a for a in manifest['avatars'] if a.get('kind') == 'skeletal']
        self.assertEqual({a['id'] for a in avatars},{'3d-'+s for s in ('tre','simon','paul','jing','julie','roxanne')})
        self.assertEqual(sorted(a['bodyType'] for a in avatars),['f','f','f','m','m','m'])
        for avatar in avatars:
            model = json.loads(Path('public'+avatar['modelUrl']).read_text())
            self.assertTrue(model['sha256'])
            for n in model['nodes']:
                for b in n['batches']:
                    self.assertTrue(b['texture'])
                    self.assertTrue(Path('public'+b['texture']).is_file())
        self.assertIn('common_walk',{c['id'] for c in manifest['avatarAnimations']})
        self.assertIn('common_a_wave',{c['id'] for c in manifest['avatarAnimations']})


if __name__ == '__main__':
    unittest.main()
