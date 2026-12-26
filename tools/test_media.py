import io
import json
from pathlib import Path
import struct
import tempfile
import unittest
import zipfile
from PIL import Image
from import_world import Importer
from legacy_media import decode_media, assemble_frames, unpack_lzh3


def gif():
    stream=io.BytesIO()
    images=[Image.new('RGB',(16,12),color) for color in ('red','blue','lime')]
    images[0].save(stream,format='GIF',save_all=True,append_images=images[1:],duration=[70,210,130],loop=2,disposal=2)
    return stream.getvalue()


class LegacyMediaTests(unittest.TestCase):
    def test_all_six_bitmap_avatars_preserve_both_native_tiles(self):
        manifest_path=Path('/app/public/imported/world.json')
        if not manifest_path.exists():self.skipTest('Original resources are not imported')
        avatars=[a for a in json.loads(manifest_path.read_text())['avatars'] if a.get('kind')!='skeletal']
        self.assertEqual(len(avatars),6)
        for avatar in avatars:
            with self.subTest(avatar=avatar['id']), Image.open(Path('/app/public')/avatar['url'].lstrip('/')) as image:
                self.assertGreater(image.height,128)
                self.assertAlmostEqual(avatar['aspect'],image.width/image.height)

    def test_fli_and_flc_preserve_palette_pixels_and_native_frame_delay(self):
        def chunk(kind,payload):return struct.pack('<IH',len(payload)+6,kind)+payload
        palette=struct.pack('<HBB',1,0,0)+bytes([0,0,0,63,0,0,0,63,0])+bytes(253*3)
        frames=[]
        for color in [1,2]:
            body=chunk(11,palette)+chunk(16,bytes([color])*64)
            frames.append(struct.pack('<IHH8x',len(body)+16,0xF1FA,2)+body)
        for magic,speed,delay in [(0xAF11,7,100),(0xAF12,125,125)]:
            header=bytearray(128)
            struct.pack_into('<I6HI',header,0,128+sum(map(len,frames)),magic,2,8,8,8,0,speed)
            with tempfile.TemporaryDirectory() as directory:
                output=Path(directory);(output/'textures').mkdir()
                media=decode_media(bytes(header)+b''.join(frames),output)
                self.assertTrue(media['timed']);self.assertEqual(media['durations'],[delay,delay])
                for url,channel in zip(media['frames'],[0,1]):
                    with Image.open(output/url.removeprefix('/imported/')) as image:
                        self.assertGreaterEqual(image.getpixel((4,4))[channel],250)
    def test_gif_without_loop_extension_plays_once_including_cache_hits(self):
        with tempfile.TemporaryDirectory() as directory:
            output=Path(directory);(output/'textures').mkdir()
            stream=io.BytesIO();first=Image.new('RGB',(8,8),'red');second=Image.new('RGB',(8,8),'blue')
            first.save(stream,format='GIF',save_all=True,append_images=[second],duration=80)
            self.assertEqual(decode_media(stream.getvalue(),output)['loop'],-1)
            self.assertEqual(decode_media(stream.getvalue(),output)['loop'],-1)
    def test_multipart_cmp_uses_native_row_names_even_without_a_base_file(self):
        with tempfile.TemporaryDirectory() as directory:
            source=io.BytesIO()
            with zipfile.ZipFile(source,'w') as archive:
                for row,col,color in [(2,1,'red'),(2,2,'lime'),(1,1,'blue'),(1,2,'yellow')]:
                    image=io.BytesIO();Image.new('RGB',(8,8),color).save(image,format='PNG')
                    archive.writestr(f'worldplayer.exe/tile{row}{col}.cmp',image.getvalue())
            source.seek(0)
            with zipfile.ZipFile(source) as archive:
                importer=Importer(archive,Path(directory))
                url=importer.texture('tile2h*2v*.cmp','worldplayer.exe')
                with Image.open(Path(directory)/url.removeprefix('/imported/')) as image:
                    self.assertEqual(image.size,(16,16))
                    self.assertEqual(image.getpixel((2,2))[:3],(255,0,0))
                    self.assertEqual(image.getpixel((2,12))[:3],(0,0,255))

    def test_missing_high_resolution_tiles_preserve_and_report_the_original_base(self):
        with tempfile.TemporaryDirectory() as directory:
            source=io.BytesIO();image=io.BytesIO();Image.new('RGB',(8,8),'red').save(image,format='PNG')
            with zipfile.ZipFile(source,'w') as archive:archive.writestr('worldplayer.exe/tile.cmp',image.getvalue())
            source.seek(0)
            with zipfile.ZipFile(source) as archive:
                importer=Importer(archive,Path(directory))
                self.assertIsNotNone(importer.texture('tile2h*2v*.cmp','worldplayer.exe'))
                self.assertEqual(importer.issues[-1]['kind'],'texture-resolution')

    def test_original_truncated_sky_is_recovered_only_from_an_exact_archive_copy(self):
        archive_path=Path('/input/client.zip') if Path('/input/client.zip').exists() else Path('/cache/client.zip')
        if not archive_path.exists():self.skipTest('Original archive cache unavailable')
        with tempfile.TemporaryDirectory() as directory, zipfile.ZipFile(archive_path) as archive:
            importer=Importer(archive,Path(directory))
            self.assertIsNotNone(importer.texture('skyb8.cmp','worldplayer.exe/STtest/tex'))
            self.assertEqual(importer.issues[-1]['kind'],'texture-recovered')

    def test_timed_gif_preserves_distinct_frames_durations_and_loop(self):
        with tempfile.TemporaryDirectory() as directory:
            output=Path(directory); (output/'textures').mkdir()
            media=decode_media(gif(),output)
            self.assertEqual(media['durations'],[70,210,130])
            self.assertEqual(media['loop'],2)
            self.assertTrue(media['timed'])
            for url,color in zip(media['frames'],[(255,0,0),(0,0,255),(0,255,0)]):
                with Image.open(output/url.removeprefix('/imported/')) as image:
                    self.assertEqual(image.getpixel((8,6))[:3],color)
            self.assertEqual(decode_media(gif(),output),media)

    def test_material_frame_is_zero_based_and_side_selector_is_one_based(self):
        with tempfile.TemporaryDirectory() as directory:
            source=io.BytesIO()
            with zipfile.ZipFile(source,'w') as archive:archive.writestr('worldplayer.exe/test.gif',gif())
            source.seek(0)
            with zipfile.ZipFile(source) as archive:
                importer=Importer(archive,Path(directory))
                self.assertEqual(importer.texture('test1s*.gif','worldplayer.exe'),importer.texture('test.gif','worldplayer.exe',0))
                second=importer.texture('test2s*.gif','worldplayer.exe')
                self.assertEqual(second,importer.texture('test.gif','worldplayer.exe',1))
                self.assertNotEqual(second,importer.texture('test.gif','worldplayer.exe',0))
                self.assertIsNone(importer.texture('test.gif','worldplayer.exe',99))
                self.assertEqual(importer.issues[-1]['kind'],'texture-frame')

    def test_numeric_basename_is_preserved_when_both_short_and_long_files_exist(self):
        with tempfile.TemporaryDirectory() as directory:
            source=io.BytesIO()
            with zipfile.ZipFile(source,'w') as archive:
                archive.writestr('worldplayer.exe/sky.gif',gif())
                archive.writestr('worldplayer.exe/sky1.gif',gif())
            source.seek(0)
            with zipfile.ZipFile(source) as archive:
                importer=Importer(archive,Path(directory))
                media=importer.media('sky12h*.gif','worldplayer.exe')
                self.assertEqual(media['source'],'worldplayer.exe/sky1.gif')
                self.assertEqual(media['options'],{'h':2})
                self.assertEqual(len(media['frames']),1)

    def test_tiles_keep_order_and_reject_incomplete_groups(self):
        with tempfile.TemporaryDirectory() as directory:
            output=Path(directory);(output/'textures').mkdir()
            media=decode_media(gif(),output)
            with self.assertRaisesRegex(ValueError,'Incomplete'):
                assemble_frames(media,{'h':4},output)
            self.assertEqual(len(assemble_frames(media,{'h':2},output)),1)
            combined=assemble_frames(media,{'v':3},output)
            with Image.open(output/combined[0].removeprefix('/imported/')) as image:
                self.assertEqual(image.size,(16,36))
                self.assertEqual(image.getpixel((8,30))[:3],(0,255,0))

    def test_lzh3_demultiplexes_without_using_embedded_paths(self):
        raw=bytearray(80);raw[:4]=b'LzH3';struct.pack_into('<I',raw,12,2)
        raw+=b'../../video.mov\0sound.wav\0'
        for stream,payload in [(1,b'LzH2video'),(0,b'RIFFsound')]:
            raw+=struct.pack('<BHH',stream,len(payload)-1,0)+payload
        self.assertEqual(unpack_lzh3(raw),b'LzH2video')
        with self.assertRaisesRegex(ValueError,'bounds'):
            unpack_lzh3(raw[:-2])

    def test_original_penguin_tiles_decode_as_images_without_invented_timing(self):
        archive_path=Path('/input/client.zip') if Path('/input/client.zip').exists() else Path('/cache/client.zip')
        if not archive_path.exists():self.skipTest('Original archive cache unavailable')
        with tempfile.TemporaryDirectory() as directory, zipfile.ZipFile(archive_path) as archive:
            output=Path(directory);importer=Importer(archive,output)
            media=importer.media('penguinm.mov','worldplayer.exe/AvatarGallery/tex')
            self.assertEqual(len(media['frames']),2)
            self.assertFalse(media['timed'])
            full=importer.texture('penguinm1s*2v*.mov','worldplayer.exe/AvatarGallery/tex')
            with Image.open(output/full.removeprefix('/imported/')) as image:self.assertEqual(image.size,(128,256))
            self.assertEqual(importer.texture('penguinm2v*.mov','worldplayer.exe/AvatarGallery/tex'),full)
            raw=archive.read('worldplayer.exe/AvatarGallery/tex/penguinm.mov')
            wrapper=bytearray(72);wrapper[:4]=b'LzH3';struct.pack_into('<I',wrapper,12,1)
            wrapper+=b'../video.mov\0'+struct.pack('<BHH',0,len(raw)-1,0)+raw
            multiplexed=decode_media(bytes(wrapper),output)
            self.assertEqual(multiplexed['format'],'LzH3')
            self.assertEqual(len(multiplexed['frames']),2)
            self.assertEqual((output/media['frames'][0].removeprefix('/imported/')).read_bytes(),
                             (output/multiplexed['frames'][0].removeprefix('/imported/')).read_bytes())


if __name__=='__main__':unittest.main()
