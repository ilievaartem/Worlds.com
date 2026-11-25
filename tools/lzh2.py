"""Adapt Worlds indexed MOV headers to the sequential LzH2 stream layout.

Worlds puts the first frame offset/size in an index after the palette/Huffman
header, leaving the usual first-frame-size field zero. The frame payload and
its next-size chain are unchanged. No compressed data is guessed or rewritten.
"""
import struct


def sequential_lzh2(data: bytes) -> bytes:
    if len(data) < 34 or data[:4] != b'LzH2':
        return data
    flags, = struct.unpack_from('<H', data, 4)
    first_size, = struct.unpack_from('<H', data, 30)
    if not flags & 0x80 or first_size:
        return data
    header_size, = struct.unpack_from('<H', data, 28)
    index = 34 + header_size
    if index + 6 > len(data):
        raise ValueError('Truncated indexed LzH2 header')
    first_offset, first_size = struct.unpack_from('<IH', data, index)
    if first_offset < index + 6 or first_size <= 16 or first_offset + first_size > len(data):
        raise ValueError('Invalid indexed LzH2 frame bounds')
    result = bytearray(data[:index] + data[first_offset:])
    struct.pack_into('<H', result, 4, flags & ~0x80)
    struct.pack_into('<H', result, 30, first_size)
    struct.pack_into('<H', result, 32, 0)
    return bytes(result)
