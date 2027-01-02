"""Raise the text limit of a whisper.cpp model file. The engine stops at n_text_ctx/2 - 4 pieces per block, so store 896 instead of 448.
Position table grows with zero rows that are never read: 4 start pieces + 444 = 448. Only safe WITHOUT a starting word list.
python3 scripts/raise-whisper-text-limit.py in.bin out.bin"""
import struct, sys
b = open(sys.argv[1], "rb").read(); h = list(struct.unpack_from("<12i", b)); assert h[0] == 0x67676d6c and h[6] == 448, h
name = b"decoder.positional_embedding"; i = b.index(name); assert b.count(name) == 1
dims, ln, typ, state, ctx = struct.unpack_from("<5i", b, i - 20); assert (dims, ln, typ, state, ctx) == (2, len(name), 0, h[7], 448), (dims, ln, typ, state, ctx)
e = i + len(name) + 4 * state * ctx
out = b[:24] + struct.pack("<i", 896) + b[28:i - 4] + struct.pack("<i", 896) + b[i:e] + bytes(4 * state * ctx) + b[e:]
assert len(out) == len(b) + 4 * state * 448; open(sys.argv[2], "wb").write(out); print("ok", len(b), "->", len(out))
