"""Pack the original GLBs into reversible byte planes for the MaiK renderer."""
import gzip
import json
import struct
import sys
from pathlib import Path

def pack(src):
    raw = src.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20+size])
    start = 0
    chunks = []
    for view, acc in zip(doc['bufferViews'],doc['accessors']):
        offset = 28 + size + view['byteOffset']
        length = view['byteLength']
        stride = length // acc['count']
        if length < 32768 or not 0 < stride <= 64 or length % stride:
            continue
        if offset > start:
            chunks.append((raw[start:offset],1))
        chunks.append((raw[offset:offset+length],stride))
        start = offset + length
    if start < len(raw):
        chunks.append((raw[start:],1))
    out = bytearray(struct.pack('<II',len(raw),len(chunks)))
    for chunk,stride in chunks:
        out.extend(struct.pack('<IB',len(chunk),stride))
        for i in range(stride):
            out.extend(chunk[i::stride])
    packed = gzip.compress(out,compresslevel=9,mtime=0)
    Path('maik-models',src.stem+'.v1.bin').write_bytes(packed)
    print(src.name,len(raw),len(packed))

for model in sys.argv[1:]:
    pack(Path(model))
