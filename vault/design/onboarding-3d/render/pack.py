# geo.bin + rendered stops -> small files for the page: shapes.bin, v-*.webp (light), z-*.webp (distance), place.json
import sys, json, os, glob, numpy as np; from PIL import Image
SRC, GEO, OUT = sys.argv[1], sys.argv[2], sys.argv[3]; os.makedirs(OUT, exist_ok=True)
b = open(GEO, 'rb').read(); n = int.from_bytes(b[:4], 'little'); H = json.loads(b[4:4+n]); at = 4+n; g = lambda o, c, t: np.frombuffer(b, t, c, at+o)
P = g(H['pos'], H['nv']*3, np.float32).reshape(-1, 3); T = g(H['tol'], H['nv'], np.uint8); I = g(H['idx'], H['ni'], np.uint32).reshape(-1, 3).astype(np.int64)
Q = []
for l in H['leaves'].values():
    m = g(l['mesh'], l['q']*3, np.float32).reshape(-1, 3); w = g(l['mat'], l['n']*12, np.float32).reshape(-1, 3, 4); Q.append(np.einsum('nij,qj->nqi', w[:, :, :3], m)+w[:, None, :, 3])
Q = np.concatenate(Q) if Q else np.zeros((0, 4, 3), np.float32); print('cards', len(Q)); 
v = P[I]; far = np.abs(v[..., :2]).max((1, 2)) > 63; qf = np.abs(Q[..., :2]).max((1, 2)) > 63; head, blob = {'parts': []}, b''
def varint(a):   # small steps take one byte
    d = np.diff(a, prepend=0); z = np.where(d >= 0, d*2, -d*2-1).astype(np.uint64); out = np.zeros((len(z), 5), np.uint8); k = np.ones(len(z), int)
    for i in range(5): out[:, i] = (z >> np.uint64(7*i)) & np.uint64(127)
    for i in range(1, 5): k = np.where((z >> np.uint64(7*i)) > 0, i+1, k)
    m = np.arange(5) < k[:, None]; out |= (np.arange(5) < (k-1)[:, None]).astype(np.uint8)*128; return out[m].tobytes()
for f, sc in ((False, 512), (True, 16)):
    t = I[far == f]; q = np.concatenate([np.round(P*sc), T[:, None]], 1); used = np.unique(t); rm = np.zeros(len(P), np.int64); rm[used] = np.arange(len(used)); V, inv = np.unique(np.clip(q[used], -32767, 32767).astype(np.int16), axis=0, return_inverse=True); t = inv.ravel()[rm[t]]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    seen = np.full(len(V), -1); fl = t.ravel(); u, first = np.unique(fl, return_index=True); order = u[np.argsort(first)]; seen[order] = np.arange(len(order)); V = V[order]; fl = seen[fl]; c = np.clip(np.round(Q[qf == f]*sc), -32767, 32767).astype(np.int16)
    blob += b'\0'*(-len(blob) % 4); p = {'s': sc, 'nv': len(V), 'ni': len(fl), 'nq': len(c), 'v': len(blob)}; blob += V.astype(np.int16).tobytes(); blob += b'\0'*(-len(blob) % 4); p['q'] = len(blob); blob += c.tobytes(); p['i'] = len(blob); e = varint(fl); blob += e; p['ib'] = len(e); head['parts'].append(p); print(p)
j = json.dumps(head).encode(); j += b' '*(-len(j) % 4); open(OUT+'/shapes.bin', 'wb').write(len(j).to_bytes(4, 'little')+j+blob); print('shapes', os.path.getsize(OUT+'/shapes.bin')//1024, 'KB')
sharp = lambda k: next((f for f in (f"{os.path.dirname(SRC.rstrip('/'))}/hi/{os.path.basename(SRC.rstrip('/'))}/{k}.png",) if os.path.exists(f)), f'{SRC}/{k}.png')   # the last view of a room is lit twice as sharp
M = json.load(open(SRC+'/keys.json')); out = {'path': M['path'], **({'free': 1} if os.environ.get('FREE') else {}), 'keys': {}, 'size': {'shapes.bin': os.path.getsize(OUT+'/shapes.bin')}}
for k, q in M['keys'].items():
    if not os.path.exists(f'{SRC}/{k}.png') or not os.path.exists(f'{SRC}/{k}_z.png'): continue
    Image.open(sharp(k)).convert('RGB').save(f'{OUT}/v-{k}.webp', quality=int(os.environ.get('Q', 84)), method=6); d = np.asarray(Image.open(f'{SRC}/{k}_z.png')).astype(float)/65535; z = np.where(d > 0, .5/np.maximum(d, 1e-9), 4000); e = np.clip(np.round(np.log(np.clip(z, .3, 4000)/.3)/np.log(4000/.3)*4095), 0, 4095).astype(np.uint32); Image.fromarray(np.dstack([e >> 4, (e & 15)*16+8, 0*e]).astype(np.uint8)).save(f'{OUT}/z-{k}.webp', lossless=True, quality=100, method=6)
    q['cam'] = [[round(x, 6) for x in r] for r in q['cam']]; out['keys'][k] = q
    for f in (f'v-{k}.webp', f'z-{k}.webp'): out['size'][f] = os.path.getsize(f'{OUT}/{f}')
json.dump(out, open(OUT+'/place.json', 'w')); print('keys', len(out['keys']), 'total MB', round(sum(out['size'].values())/1e6, 1), 'light', sum(v for k, v in out['size'].items() if k[0] == 'v')//1024, 'distance', sum(v for k, v in out['size'].items() if k[0] == 'z')//1024)
