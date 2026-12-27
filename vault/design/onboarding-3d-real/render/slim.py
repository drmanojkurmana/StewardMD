# python3 slim.py <name> : the baked place in a smaller file (points reordered and packed, no visible change): name.bin -> name2.bin
import sys, json, struct, numpy as np
f = sys.argv[1]; D = '/home/user/live/models/'; b = open(D+f+'.bin', 'rb').read(); n = struct.unpack('<I', b[:4])[0]; h = json.loads(b[4:4+n]); at = 4+n; out = b''; H = {**h, 'v': 2, 'groups': {}}
for k, q in h['groups'].items():
    v = np.frombuffer(b, np.uint8, q['nv']*16, at+q['at']).reshape(-1, 16); I = np.frombuffer(b, np.uint32, q['ni'], at+q['at']+q['nv']*16)
    u, inv = np.unique(v[:, :16].copy().view('V16').ravel(), return_inverse=True); v = u.view(np.uint8).reshape(-1, 16); I = inv.ravel()[I]
    _, first = np.unique(I, return_index=True); order = I[np.sort(first)]; re = np.empty(len(v), np.int64); re[order] = np.arange(len(order)); v = v[order]; I = re[I]
    d = np.diff(I, prepend=0); z = np.where(d < 0, -2*d-1, 2*d).astype(np.uint32); L = []
    big = np.zeros((len(z), 5), np.uint8); ln = np.ones(len(z), int); x = z.copy()
    for i in range(5): big[:, i] = x & 127; x >>= 7; more = x > 0; big[:, i] |= (more*128).astype(np.uint8); ln += more
    ib = big[np.arange(5)[None] < ln[:, None]].tobytes(); s = v.view(np.uint16).reshape(-1, 8); nr = v[:, 8:11].view(np.int8).astype(np.float32); nr /= np.maximum(np.abs(nr).sum(1), 1)[:, None]
    ox, oy = nr[:, 0].copy(), nr[:, 1].copy(); m = nr[:, 2] < 0; ox[m], oy[m] = ((1-np.abs(nr[m, 1]))*np.where(nr[m, 0] >= 0, 1, -1), (1-np.abs(nr[m, 0]))*np.where(nr[m, 1] >= 0, 1, -1)); o8 = np.round(np.stack([ox, oy], 1)*127).astype(np.int8)
    raw = s[:, [0, 1, 2, 6, 7]].astype('<u2').tobytes()+o8.tobytes()+s[:, 3].astype(np.uint8).tobytes(); raw += b'\0'*(len(raw) % 2); assert s[:, 3].max() < 256
    H['groups'][k] = {**q, 'at': len(out), 'nv': len(v), 'ib': len(ib)}; out += raw+ib; out += b'\0'*(len(out) % 2); print(k, q['nv'], '->', len(v), 'index', len(ib))
j = json.dumps(H, separators=(',', ':')).encode(); j += b' '*((-len(j)-4) % 4); open(D+f+'2.bin', 'wb').write(struct.pack('<I', len(j))+j+out); print(f, len(b), '->', len(out)+len(j))
