# python3 tight.py <file...> : shapes.bin of a place and *2.bin models, packed tighter with nothing lost (columns of small steps, then zipped)
import sys, gzip, json, os, numpy as np
raw = lambda p: (lambda b: gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)(open(p, 'rb').read())
zz = lambda a: ((a.astype(np.int16).astype(np.int32) << 1) ^ (a.astype(np.int16).astype(np.int32) >> 15)).astype(np.uint16)
two = lambda u: (u & 255).astype(np.uint8).T.tobytes()+(u >> 8).astype(np.uint8).T.tobytes()
step = lambda A: np.diff(A.astype(np.int64), axis=0, prepend=0)
pad = lambda b, n: b+b'\0'*(-len(b) % n)
for f in sys.argv[1:]:
    b = raw(f); n = int.from_bytes(b[:4], 'little'); H = json.loads(b[4:4+n]); o = 4+n; was = os.path.getsize(f)
    if H.get('tight'): continue
    out = b''
    if 'parts' in H:
        for p in H['parts']:
            V = np.frombuffer(b, np.int16, p['nv']*4, o+p['v']).reshape(-1, 4); C = np.frombuffer(b, np.int16, p['nq']*12, o+p['q']).reshape(-1, 4, 3).astype(np.int32); I = b[o+p['i']:o+p['i']+p['ib']]
            C = C[np.lexsort((C[:, 0, 2] >> 6, C[:, 0, 1] >> 6, C[:, 0, 0] >> 6))]
            p['v'] = len(out); out = pad(out+two(zz(step(V))), 4); p['q'] = len(out); out = pad(out+two(zz(np.concatenate([step(C[:, 0]), C[:, 1]-C[:, 0], C[:, 3]-C[:, 0]], 1))), 4); p['i'] = len(out); out = pad(out+I, 4)
    else:
        for g in H['groups'].values():
            N = g['nv']; a = o+g['at']; s = np.frombuffer(b, np.uint16, N*5, a).reshape(-1, 5); o8 = np.frombuffer(b, np.int8, N*2, a+N*10).reshape(-1, 2); m = np.frombuffer(b, np.uint8, N, a+N*12); e = a+N*13+(N*13) % 2; I = b[e:e+g['ib']]
            z8 = lambda d: (lambda i: ((i << 1) ^ (i >> 7)) & 255)(d.astype(np.int8).astype(np.int32)).astype(np.uint8).T.tobytes()
            g['at'] = len(out); r = two(zz(step(s)))+z8(step(o8))+z8(step(m[:, None])); out += pad(r, 2)+I; out = pad(out, 2)
    H['tight'] = 1; j = json.dumps(H, separators=(',', ':')).encode(); j += b' '*(-(len(j)+4) % 4); z = gzip.compress(len(j).to_bytes(4, 'little')+j+out, 9, mtime=0); open(f, 'wb').write(z)
    q = os.path.dirname(f)+'/place.json'
    if 'parts' in H and os.path.exists(q): J = json.load(open(q)); J['size']['shapes.bin'] = len(z); json.dump(J, open(q, 'w'), separators=(',', ':'))
    print(os.path.basename(os.path.dirname(f)), os.path.basename(f), was//1024, '->', len(z)//1024, 'KB')
