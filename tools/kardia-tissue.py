#!/usr/bin/env python3
"""Light, fat and coronary branches for the 3D hearts of Kardia that are not ours (kardia/probelab, kardia/angiolab), without touching their files.
   python3 tools/kardia-tissue.py <work>     work: bon mus ner ves vis of tools/neuron-limbs-src.mjs (Z-Anatomy, CC BY-SA 4.0)
Writes kardia/probelab/kardia-tissue.bin.gz: a length, a JSON list, then for each mesh of anatomy.json one byte each for the light that
reaches a corner, how near a coronary vessel or a groove lies (fat), and edge or hollow; then the coronary tree of the atlas laid over this
heart (corners in metres, float32; triangles, uint16; the same three bytes). The meshes of the lab are not moved: its echo planes hang on them."""
import gzip, json, re, struct, sys, numpy as np, trimesh, fast_simplification
from scipy.spatial import cKDTree
from trimesh.ray.ray_pyembree import RayMeshIntersector
code = open('atlas-pipeline/anatoscale_organs.py').read(); sys.argv = ['x', sys.argv[1], '.'] + sys.argv[2:]; exec(code[:code.index('def thorax(o):')])          # mesh(), smooth(), outward(), weld()
# --- AngioLab: both sizes of its heart; fat where its own vessel lines run ---
def angiolab():
    A = 'kardia/angiolab/'; H_ = {'meshes': [], 'extra': []}; out = bytearray(); pts = np.vstack([np.array(v['points']) for f in ('right', 'left', 'co') for v in json.load(open(A + f'anatomy/coronary-{f}.json'))['vessels'] if v['system'] in ('left', 'right')]) / 10; CT = cKDTree(pts)
    for size in ('heart', 'heart-lite'):
        b = open(A + f'anatomy/{size}.glb', 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]; G = {}
        def acc(i): q = J['accessors'][i]; v = J['bufferViews'][q['bufferView']]; dt = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[q['componentType']]; c = 3 if q['type'] == 'VEC3' else 1; z = c * np.dtype(dt).itemsize; st = v.get('byteStride') or z; raw = np.frombuffer(B, 'u1', (q['count'] - 1) * st + z, v.get('byteOffset', 0) + q.get('byteOffset', 0)); return np.frombuffer(np.r_[raw, np.zeros(st - z, 'u1')].reshape(-1, st)[:, :z].tobytes(), dt).reshape(-1, c)          # positions and normals lie interleaved
        for nd in J['nodes']:
            if 'mesh' in nd: p = J['meshes'][nd['mesh']]['primitives'][0]; G[nd['name']] = (acc(p['attributes']['POSITION']).astype(float) / 10, acc(p['indices']).reshape(-1, 3).astype(int), 'NORMAL' in p['attributes'] and acc(p['attributes']['NORMAL']).astype(float))
        ch = ['lv', 'rv', 'la', 'ra']; R = caster([(V, F) for V, F, _ in G.values()]); RC = caster([G[k][:2] for k in ch]); T = {k: cKDTree(G[k][0]) for k in ch}
        for k, (V, F, N) in G.items():
            ao = light(V, N, R, 2.6); fat = np.zeros(len(V))
            if k in ch: far = [q for q in ch if (q in ('lv', 'rv')) != (k in ('lv', 'rv'))]; g = np.min([T[q].query(V)[0] for q in far], 0); fat = np.maximum(np.exp(-(CT.query(V)[0] / 0.40) ** 2), 0.95 * np.exp(-(g / 0.5) ** 2)) * np.clip((light(V, N, RC, 9.0, 32) - 0.35) / 0.2, 0, 1)
            a = np.clip(np.round(np.c_[ao, fat, np.full(len(V), 0.5)] * 255), 0, 255).astype('u1'); H_['meshes'].append([f'{k}:{len(V)}', len(out), len(V)]); out.extend(a.tobytes()); out.extend(b'\0' * (-len(out) % 4))
    save(A, H_, out)
def save(D, H_, out):
    h = json.dumps(H_, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4); open(D + 'kardia-tissue.bin.gz', 'wb').write(gzip.compress(struct.pack('<I', len(h)) + h + bytes(out), 9, mtime=0)); import os; print(D, 'bytes', os.path.getsize(D + 'kardia-tissue.bin.gz'))
def merged(L): o, P, T = 0, [], []; [(P.append(V), T.append(F + sum(len(q) for q in P[:-1]))) for V, F in L]; return np.vstack(P), np.vstack(T)
def caster(L): return RayMeshIntersector(trimesh.Trimesh(*merged(L), process=False))
def normals(V, F): return np.array(trimesh.Trimesh(V, F, process=False).vertex_normals)
def light(V, N, R, far, rays=64):
    i = np.arange(rays) + 0.5; ct, st, th = np.sqrt(1 - i / rays), np.sqrt(i / rays), 2 * np.pi * i * (1 + 5 ** 0.5) / 2; a = np.where(np.abs(N[:, :1]) > 0.8, [[0, 1.0, 0]], [[1.0, 0, 0]]); X = np.cross(N, a); X /= np.linalg.norm(X, axis=1)[:, None] + 1e-9; Y = np.cross(N, X); s = np.zeros(len(V))
    for k in range(rays): d = X * np.cos(th[k]) * st[k] + Y * np.sin(th[k]) * st[k] + N * ct[k]; O = V + N * 0.03 + d * 0.01; loc, ri, _ = R.intersects_location(O, d, multiple_hits=False); h = np.zeros(len(V)); h[ri] = np.exp(-np.linalg.norm(loc - O[ri], axis=1) / far * 2.2); s += h
    return 1 - s / rays
angiolab()
if 'angiolab' in sys.argv: sys.exit()
# --- Probe Lab ---
D = 'kardia/probelab/'; J = json.load(open(D + 'assets/anatomy.json')); B = open(D + 'assets/anatomy.bin', 'rb').read()
M = [(t, np.frombuffer(B, '<f4', t['positionCount'], t['positionOffset']).reshape(-1, 3).astype(float) * 100, np.frombuffer(B, '<u4', t['indexCount'], t['indexOffset']).reshape(-1, 3).astype(int)) for t in J['meshes']]; G = {t['name']: (V, F) for t, V, F in M}
# --- the coronary tree of the atlas, chamber by chamber onto this heart ---
pair = {'left_ventricle': 'Left_ventricle', 'right_ventricle': 'Right_ventricle', 'left_cardiac_atrium': 'Left_atrium', 'right_cardiac_atrium': 'Right_atrium'}; Z = {a: mesh('ves', b) for a, b in pair.items()}; rng = np.random.default_rng(2)
pt = {a: trimesh.sample.sample_surface(trimesh.Trimesh(*Z[a], process=False), 2500, seed=1)[0] for a in pair}; T = {a: cKDTree(G[a][0]) for a in pair}; A = np.vstack([pt[a].mean(0) for a in pair] + [np.zeros(3)]); H = np.zeros((4, 3))
c0, c1 = np.array([pt[a].mean(0) for a in pair]), np.array([G[a][0].mean(0) for a in pair]); W0, _, _ = trimesh.registration.procrustes(c0, c1, reflection=False); L, t0 = W0[:3, :3], W0[:3, 3]
for it in range(80):
    P, Q = [], []
    for a in pair: x = pt[a] @ L.T + t0; d, j = T[a].query(x); ok = d < np.quantile(d, 0.85); P.append(pt[a][ok]); Q.append(G[a][0][j[ok]])
    P, Q = np.vstack(P), np.vstack(Q)
    if it < 40: W0, _, _ = trimesh.registration.procrustes(P, Q, reflection=False); L, t0 = W0[:3, :3], W0[:3, 3]
    else: h = np.c_[P, np.ones(len(P))]; S_ = np.linalg.lstsq(h, Q, rcond=None)[0]; L, t0 = L * 0.5 + S_[:3].T * 0.5, t0 * 0.5 + S_[3] * 0.5
print('atlas heart on this heart: surfaces apart (cm)', round(float(np.mean(d)), 2), 'stretch', np.round(np.linalg.svd(L)[1], 2))
outer = [k for k in G if k in pair or k == 'interventricular_septum']; EV, EF = merged([G[k] for k in outer]); EN = normals(EV, EF); open_ = light(EV + 0, EN, caster([G[k] for k in outer]), 9.0, 48); see = open_ > 0.45; TV = cKDTree(EV[see]); SV, SN = EV[see], EN[see]
ZV, ZF = merged([(Z[a][0], outward(*Z[a])) for a in pair]); ZN = normals(ZV, ZF); TZ = cKDTree(ZV)
def surf(T_, V_, N_, x, k): d, j = T_.query(x, k=k); w = 1 / (d + 0.05); w /= w.sum(1)[:, None]; p = (V_[j] * w[..., None]).sum(1); n = (N_[j] * w[..., None]).sum(1); return p, n / (np.linalg.norm(n, axis=1)[:, None] + 1e-9)
extra = []
for kind, rx, tris in (('coronary', 'Right_coronary_artery|Right_inferolateral_branch_of_right_coronary_artery|Left_coronary_artery|Anterior_interventricular_artery|Circumflex_artery_of_heart', 7000), ('vein', 'Great_cardiac_vein|Middle_cardiac_vein|Inferior_vein_of_left_ventricle.*', 5000)):
    V, F = mesh('ves', rx); F = outward(V, F); p, n = surf(TZ, ZV, ZN, V, 8); up = np.clip(((V - p) * n).sum(1), -0.05, 0.6); x = V @ L.T + t0
    for _ in range(3): q, m = surf(TV, SV, SN, x, 10); x = x - m * (((x - q) * m).sum(1) - (up * 0.9 + 0.07))[:, None]
    x = smooth(x, F, 6, 0.5, -0.52); q, m = surf(TV, SV, SN, x, 10); d = np.linalg.norm(x - q, axis=1); far = d > 1.1; F = F[~far[F].any(1)]; x, F = fast_simplification.simplify(x.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - tris / len(F)), agg=3); x, F = weld(x.astype(float), F, 4); F = outward(x, F); extra.append((kind, x, F)); print(kind, len(F), 'dropped corners', int(far.sum()))
# --- per corner ---
heart = [k for t, _, _ in M for k in [t['name']] if t['layer'] == 'heart']; ves = [t['name'] for t, _, _ in M if t['layer'] == 'vessels']; bone = [t['name'] for t, _, _ in M if t['layer'] == 'bone']; EX = [(x, F) for _, x, F in extra]; RH = caster([G[k] for k in heart + ves] + EX); RB = caster([G[k] for k in bone]); RL = caster([G['liver_capsule']]); CT = cKDTree(np.vstack([x for x, _ in EX] + [G[k][0] for k in ('left_coronary_artery', 'right_coronary_artery', 'coronary_sinus')])); grp = {k: cKDTree(G[k][0]) for k in pair}
def bytes_(name, V, F, R, far):
    N = normals(V, F); ao = smooth(light(V, N, R, far)[:, None], F, 1)[:, 0]; e, _ = edges(F); d = np.maximum(np.bincount(e.ravel(), minlength=len(V)), 1).astype(float); lap = np.zeros_like(V); np.add.at(lap, e[:, 0], V[e[:, 1]] - V[e[:, 0]]); np.add.at(lap, e[:, 1], V[e[:, 0]] - V[e[:, 1]]); lap /= d[:, None]; size = np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1).mean(); cv = np.clip(0.5 - (lap * N).sum(1) / size * 1.2, 0, 1); fat = np.zeros(len(V))
    if name in pair or name == 'interventricular_septum':
        out = np.clip((light(V, N, caster([G[k] for k in outer]), 9.0, 32) - 0.35) / 0.2, 0, 1); near = np.exp(-(CT.query(V)[0] / 0.42) ** 2); up_ = 'atrium' in name; oth = [k for k in pair if ('atrium' in k) != up_ and k != name]; g = min((np.inf, )) if not oth else np.min([grp[k].query(V)[0] for k in oth], 0); near = np.maximum(near, 0.95 * np.exp(-(g / 0.55) ** 2)); fat = near * out
    return np.clip(np.round(np.c_[ao, fat, cv] * 255), 0, 255).astype('u1')
H_ = {'meshes': [], 'extra': []}; out = bytearray()
def put(a): o = len(out); out.extend(a.tobytes()); out.extend(b'\0' * (-len(out) % 4)); return o
for t, V, F in M:
    if t['layer'] == 'skin': continue
    R, far = (RB, 3.0) if t['layer'] == 'bone' else (RL, 5.0) if t['layer'] == 'liver' else (RH, 2.6); H_['meshes'].append([t['name'], put(bytes_(t['name'], V, F, R, far)), len(V)])
for kind, V, F in extra: H_['extra'].append([kind, put((V / 100).astype('<f4')), len(V), put(F.astype('<u2')), F.size, put(bytes_(kind, V, F, RH, 1.2))])
save(D, H_, out)
