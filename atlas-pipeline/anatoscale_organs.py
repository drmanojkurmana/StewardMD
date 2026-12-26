#!/usr/bin/env python3
"""AnatoScale organs from Z-Anatomy (CC BY-SA 4.0, on BodyParts3D), in the same frame as the packs they replace: cm, x to the patient's left, y up, z front.
  node tools/neuron-limbs-src.mjs <FBX> <work>/<vis|ves|ner|bon|mus>     (VisceralSystem100, CardioVascular41, NervousSystem100, SkeletalSystem100, MuscularSystem100)
  python3 atlas-pipeline/anatoscale_organs.py <work> <out dir> heart lungs liver gut organ brain
Writes <out>/<organ>.glb and <organ>.json (parts). Node names stay key|side|fma, so labels, search and CT links keep working.
Corner colour: r light that reaches it, g how near a vessel or groove with fat it is, b edge or hollow, a 1."""
import sys, json, re, struct
import numpy as np, trimesh, fast_simplification
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from trimesh.ray.ray_pyembree import RayMeshIntersector
W, OUT, WHICH = sys.argv[1], sys.argv[2], sys.argv[3:]; SRC = {}; OLDDIR = __import__('os').environ.get('OLD', 'atlas/anatoscale')      # OLD: the packs being replaced
def src(k):
    if k not in SRC: SRC[k] = (json.load(open(f'{W}/{k}.json')), np.fromfile(f'{W}/{k}.bin', 'f4').reshape(-1, 3))
    return SRC[k]
def weld(V, F=None, nd=3):
    u, inv = np.unique(np.round(V, nd), axis=0, return_inverse=True); inv = inv.ravel(); F = (inv.reshape(-1, 3) if F is None else inv[F]); ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F = F[ok]; _, one = np.unique(np.sort(F, 1), axis=0, return_index=True); return u.astype(float), F[np.sort(one)]
def mesh(k, rx):
    """All meshes of source k whose whole name matches, welded, cm."""
    L, A = src(k); V = [A[x['off']:x['off'] + x['n']] for x in L if x['n'] > 60 and re.fullmatch(rx, x['name'])]
    if not V: raise SystemExit(f'nothing called {rx} in {k}')
    return weld(np.vstack(V).astype(float))
def edges(F): e = np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); return np.unique(e, axis=0, return_counts=True)
def smooth(X, F, n, k=0.5, mu=None, hold=None):
    e, _ = edges(F); d = np.bincount(e.ravel(), minlength=len(X)).astype(float); d = np.maximum(d, 1).reshape((-1,) + (1,) * (X.ndim - 1))
    for i in range(n * (2 if mu else 1)):
        s = np.zeros_like(X); np.add.at(s, e[:, 0], X[e[:, 1]]); np.add.at(s, e[:, 1], X[e[:, 0]]); q = k if not mu or i % 2 == 0 else mu; Y = X + q * (s / d - X); X = Y if hold is None else np.where(hold[:, None], X, Y)
    return X
def outward(V, F):
    lab = trimesh.graph.connected_component_labels(np.vstack([F[:, [0, 1]], F[:, [1, 2]]]), len(V)); m = trimesh.Trimesh(V, F.copy(), process=False); trimesh.repair.fix_winding(m); F = np.array(m.faces); fl = lab[F[:, 0]]
    for c in np.unique(fl):
        f = fl == c; T = V[F[f]] - V[F[f]].reshape(-1, 3).mean(0)
        if np.einsum('ij,ij->i', T[:, 0], np.cross(T[:, 1], T[:, 2])).sum() < 0: F[f] = F[f][:, ::-1]
    return F
def rim(V, F, wall, deep):
    """An open end of a vessel gets a wall: its edge is turned in, as a cut vessel looks."""
    d = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); have = {tuple(x) for x in d}; bd = np.array([x for x in d if (x[1], x[0]) not in have])
    if not len(bd): return V, F
    N = trimesh.Trimesh(V, F, process=False).vertex_normals; isb = np.zeros(len(V), bool); isb[bd.ravel()] = True; inn = np.zeros_like(V); e = np.vstack([d, d[:, ::-1]]); q = isb[e[:, 0]] & ~isb[e[:, 1]]; np.add.at(inn, e[q, 0], V[e[q, 1]] - V[e[q, 0]]); inn /= np.linalg.norm(inn, axis=1)[:, None] + 1e-9
    b = np.flatnonzero(isb); mp = {v: i for i, v in enumerate(b)}; n = len(V); A = V[b] - N[b] * wall; B = A + inn[b] * deep; V2 = np.vstack([V, A, B]); a = np.array([mp[x] for x in bd[:, 0]]); c = np.array([mp[x] for x in bd[:, 1]])
    F2 = np.vstack([F, np.c_[bd[:, 1], bd[:, 0], n + a], np.c_[bd[:, 1], n + a, n + c], np.c_[n + c, n + a, n + len(b) + a], np.c_[n + c, n + len(b) + a, n + len(b) + c]]); return V2, F2
def finer(V, F, want):
    while len(F) < want: V, F = trimesh.remesh.subdivide_loop(V, F, 1); V, F = weld(np.asarray(V), np.asarray(F), 4)
    return V, F
class Organ:
    def __init__(s, n): s.name, s.P, s.shade = n, [], []
    def add(s, name, V, F, tris, relax=2, fine=0, wall=0, deep=0.6, turn=True, cover=False):
        if turn: F = outward(V, F)
        if fine: V, F = finer(V, F, fine)
        if relax: V = smooth(V, F, relax, 0.5, -0.52)
        if wall: V, F = rim(V, F, wall, deep)
        if len(F) > tris * 1.05: V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=1 - tris / len(F), agg=3); V = V.astype(float)
        if s.name in ('body', 'vessels') and tris < 10 ** 6 and len(F) > tris * 1.1: V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=1 - tris / len(F), agg=7); V = V.astype(float)     # seen from two metres
        s.P.append(dict(name=name, V=V, F=F, cover=cover)); return s.P[-1]
    def bake(s, near=None, far=2.0, reach=0.7, fat=None, alone=None, rays=64, shell=None, inner=None, skin=None):
        """shell: parts that throw no shade on the others (they are often shown as glass). inner: parts inside a hollow, shaded only by each other."""
        def caster(ok):
            P, F, o = [], [], 0
            for q in s.P:
                if ok(q['name']) and q['name'] != skin: P.append(q['V']); F.append(q['F'] + o); o += len(q['V'])
            return RayMeshIntersector(trimesh.Trimesh(np.vstack(P), np.vstack(F), process=False)) if P else None
        isS = lambda n: bool(shell and re.match(shell, n)); isI = lambda n: bool(inner and re.match(inner, n)); RO, RI, RS = caster(lambda n: not isS(n)), caster(isI), caster(isS); g = (1 + 5 ** 0.5) / 2; i = np.arange(rays) + 0.5; ct = np.sqrt(1 - i / rays); st = np.sqrt(i / rays); th = 2 * np.pi * i * g; tree = cKDTree(np.vstack([q['V'] for q in s.P if near and re.match(near, q['name'])])) if near else None
        for q in s.P:
            R = RayMeshIntersector(trimesh.Trimesh(q['V'], q['F'], process=False)) if alone and re.match(alone, q['name']) else RS if isS(q['name']) else RI if isI(q['name']) else RO; V, Fq = q['V'], q['F']; N = np.array(trimesh.Trimesh(V, Fq, process=False).vertex_normals)
            if 'Nf' in q: N[q['Nf'][0]] = q['Nf'][1][q['Nf'][0]]                                                                     # where a tree is split into named pieces the light runs on
            a = np.where(np.abs(N[:, :1]) > 0.8, [[0, 1.0, 0]], [[1.0, 0, 0]]); X = np.cross(N, a); X /= np.linalg.norm(X, axis=1)[:, None] + 1e-9; Y = np.cross(N, X); s_ = np.zeros(len(V))
            def shade(R):
                s_ = np.zeros(len(V))
                for k in range(rays):
                    D = X * np.cos(th[k]) * st[k] + Y * np.sin(th[k]) * st[k] + N * ct[k]; O = V + N * 0.02 + D * 0.01; loc, ri, _ = R.intersects_location(O, D, multiple_hits=False); h = np.zeros(len(V)); h[ri] = np.exp(-np.linalg.norm(loc - O[ri], axis=1) / far * 2.2); s_ += h
                return smooth((1 - s_ / rays)[:, None], Fq, 1)[:, 0]
            ao = shade(R); own = q['name'].split('|')[0]; lone = caster(lambda n: n.split('|')[0] == own); self_ = shade(lone) if lone is not None else np.ones(len(V))                       # in its place among the others, and all alone
            e, _ = edges(Fq); L = np.zeros_like(V); d = np.bincount(e.ravel(), minlength=len(V)).astype(float); np.add.at(L, e[:, 0], V[e[:, 1]] - V[e[:, 0]]); np.add.at(L, e[:, 1], V[e[:, 0]] - V[e[:, 1]]); L /= np.maximum(d, 1)[:, None]; size = np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1).mean(); cv = np.clip(0.5 - (L * N).sum(1) / size * 1.2, 0, 1)
            nr = np.exp(-(tree.query(V)[0] / reach) ** 2) if tree is not None and not re.match(near, q['name']) else np.zeros(len(V)); q['C'] = np.c_[ao, nr, cv, self_]; q['N'] = N
            if fat: q['C'][:, 1] = tidy(fat(q['name'], V, N), Fq)
            if q['name'].startswith('eyes'): m = V - (V.min(0) + V.max(0)) / 2; m /= np.linalg.norm(m, axis=1)[:, None]; a_ = np.degrees(np.arccos(np.clip(m[:, 2], -1, 1))); q['C'] = np.c_[np.ones(len(V)), (a_ < 28.5) * 1.0, (a_ < 11) * 1.0, np.ones(len(V))]
    def write(s):
        J = {'asset': {'version': '2.0', 'extras': {'lit': 1}, 'generator': 'anatoscale_organs.py'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'buffers': []}; B = bytearray(); parts = []
        def view(a, tgt): J['bufferViews'].append({'buffer': 0, 'byteOffset': len(B), 'byteLength': a.nbytes, 'target': tgt}); B.extend(a.tobytes()); B.extend(b'\0' * (-len(B) % 4)); return len(J['bufferViews']) - 1
        for q in s.P:
            V, F = q['V'], q['F']; order = np.argsort(V[F].mean(1) @ [1, 97, 0.01]); used, inv = np.unique(F, return_inverse=True); F = inv.reshape(-1, 3); V = V[used]; C = q['C'][used]; lo, hi = V.min(0), V.max(0); c, h = (lo + hi) / 2, float((hi - lo).max() / 2); p = np.round((V - c) / h * 32767).astype('<i2'); p = np.c_[p, np.zeros(len(p), '<i2')].astype('<i2'); pv = view(p, 34962); J['bufferViews'][pv]['byteStride'] = 8
            J['accessors'].append({'bufferView': pv, 'componentType': 5122, 'normalized': True, 'count': len(V), 'type': 'VEC3', 'min': p[:, :3].min(0).tolist(), 'max': p[:, :3].max(0).tolist()}); a0 = len(J['accessors']) - 1
            J['accessors'].append({'bufferView': view(np.clip(np.round(C * 255), 0, 255).astype('u1'), 34962), 'componentType': 5121, 'normalized': True, 'count': len(V), 'type': 'VEC4'}); I = F.ravel().astype('<u2' if len(V) < 65535 else '<u4'); J['accessors'].append({'bufferView': view(I, 34963), 'componentType': 5123 if len(V) < 65535 else 5125, 'count': I.size, 'type': 'SCALAR'})
            at = {'COLOR_0': a0 + 1, 'POSITION': a0}
            if 'Nf' in q: f = np.zeros((len(V), 4), 'i1'); f[:, :3] = np.round(q['N'][used] * 127); J['accessors'].append({'bufferView': view(f, 34962), 'componentType': 5120, 'normalized': True, 'count': len(V), 'type': 'VEC4'}); at['_NRM'] = len(J['accessors']) - 1
            if 'fib' in q: f = np.c_[np.clip(np.round(q['fib'][used] / 80 * 65535), 0, 65535), q['mid'][used]].astype('<u2'); J['accessors'].append({'bufferView': view(f, 34962), 'componentType': 5123, 'count': len(V), 'type': 'VEC4'}); at['_FIB'] = len(J['accessors']) - 1
            J['meshes'].append({'primitives': [{'attributes': at, 'indices': a0 + 2}]}); J['nodes'].append({'name': q['name'], 'translation': c.tolist(), 'scale': [h] * 3, 'mesh': len(J['meshes']) - 1}); J['scenes'][0]['nodes'].append(len(J['nodes']) - 1); parts.append(q['name'])
        J['buffers'].append({'byteLength': len(B)}); j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(f'{OUT}/{s.name}.glb', 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(B), 0x004E4942) + bytes(B)); json.dump(parts, open(f'{OUT}/{s.name}.json', 'w')); import gzip; print(s.name, 'triangles', sum(len(q['F']) for q in s.P), 'parts', len(s.P), 'gz', len(gzip.compress(open(f'{OUT}/{s.name}.glb', 'rb').read(), 9)))

def clip(V, F, axis, at, keep_above):
    if at == 'low': at, keep_above = V[:, axis].min() + keep_above, False                    # the lowest so many cm
    t = V[F][:, :, axis]; ok = (t > at).all(1) if keep_above else (t < at).all(1); F = F[ok]; u, inv = np.unique(F, return_inverse=True); return V[u], inv.reshape(-1, 3)
def loops(V, F):
    """The open ends of a surface: middle, direction out of the tube, radius, and the corners round it."""
    e, c = edges(F); bd = e[c == 1]; out = []
    if not len(bd): return out
    lab = trimesh.graph.connected_component_labels(bd, len(V)); ids = np.unique(bd)
    for l in np.unique(lab[ids]):
        q = ids[lab[ids] == l]
        if len(q) < 5: continue
        c_ = V[q].mean(0); u, sv, vt = np.linalg.svd(V[q] - c_, full_matrices=False); t = vt[2]; r = np.linalg.norm(V[q] - c_, axis=1).mean(); near = V[np.linalg.norm(V - c_, axis=1) < 3 * r]; t = -t if (near.mean(0) - c_) @ t > 0 else t; out.append((c_, t, r, q))
    return out
def plane(V, F, at, n):
    """Keep what lies on the side of the plane that n points to, cut exactly."""
    a, b = trimesh.intersections.slice_faces_plane(V, F, np.asarray(n, float), np.asarray(at, float))[:2]; return weld(a, b, 4)
def rings(V, F):
    """The open edges as ordered loops of corners."""
    d = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); have = {tuple(x) for x in d}; nx = {a: b for a, b in d if (b, a) not in have}; out = []
    while nx:
        a = next(iter(nx)); L = []
        while a in nx: b = nx.pop(a); L.append(a); a = b
        if len(L) > 5: out.append(np.array(L))
    return out
def vessel(o, items, wall, tris, h=0.07, blend=0.40, src_='ves', least=3000, root=None, cutname=None):
    """The atlas pieces, refined to round tubes and fused as solids into one tree with soft forks and no seam, then named again piece by piece. Ends that lead nowhere are cut clean and show their wall. root(point): an end that runs into an organ, it reaches a little further."""
    from scipy.ndimage import distance_transform_edt as edt, gaussian_filter
    from skimage.measure import marching_cubes
    P, ends = [], []
    for i, (n, rx, cl) in enumerate(items):
        V, F = mesh(src_, rx) if isinstance(rx, str) else rx
        for f in trimesh.graph.connected_components(np.vstack([F[:, :2], F[:, 1:]]), min_len=4):
            a, b = sub(V, F, np.isin(F[:, 0], f)); a, b = finer(a, outward(a, b), least)
            if cl and cl[1] == 'low': c0 = a.mean(0); d = np.linalg.svd(a - c0, full_matrices=False)[2][0]; d = d if d[1] > 0 else -d; q = a[np.argsort(a[:, 1])[:30]].mean(0); a, b = plane(a, b, q + d * cl[2], -d)     # the first so many cm of a branch, cut square to it
            elif cl: d = np.eye(3)[cl[0]]; a, b = plane(a, b, d * cl[1], d if cl[2] else -d)
            if len(b) > 20: P.append((a, b, i, loops(a, b)))
    A = np.vstack([q[0] for q in P]); lo, hi = A.min(0) - 0.5, A.max(0) + 0.5; ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]; D = np.full([len(a) for a in ax], 9.0, 'f4'); solid = []
    for V, F, _, _ in P:
        V2, F2 = whole(V, F, 12); F2 = outward(V2, F2); R = RayMeshIntersector(trimesh.Trimesh(V2, F2, process=False)); solid.append(R); k = [slice(max(0, int((a - l) / h) - 9), int((b - l) / h) + 10) for a, b, l in zip(V2.min(0), V2.max(0), lo)]; g = np.stack(np.meshgrid(*[a[q] for a, q in zip(ax, k)], indexing='ij'), -1); inn = R.contains_points(g.reshape(-1, 3)).reshape(g.shape[:3]); d = gaussian_filter((edt(~inn) - edt(inn)).astype('f4') * h, 1.0)
        B = D[tuple(k)]; x = np.maximum(blend - np.abs(B - d), 0) / blend; D[tuple(k)] = np.minimum(B, d) - x * x * blend * 0.25
    for i, q in enumerate(P):
        for c_, t, r, _ in q[3]:
            if any(R.contains_points([c_ + t * 0.35])[0] for k, R in enumerate(solid) if k != i) or any(np.linalg.norm(c_ - e[0]) < 0.6 for k, w in enumerate(P) if k != i for e in w[3]): continue
            ends.append((c_, t, r))
    V, F, _, _ = marching_cubes(gaussian_filter(D, 0.8), 0.0, spacing=(h,) * 3); V, F = weld(V + lo, F, 4); V = smooth(V, F, 14, 0.5, -0.52); F = outward(V, F); ce = V[F].mean(1); keep = np.ones(len(F), bool)
    for c_, t, r in ends: keep &= ~(((ce - c_) @ t > -0.24) & (np.linalg.norm(ce - c_, axis=1) < 1.6 * r + 0.3))
    V, F = sub(V, F, keep); L = trimesh.graph.connected_components(np.vstack([F[:, :2], F[:, 1:]]), min_len=1); big = np.concatenate([q for q in L if len(q) > 0.03 * len(V)]); V, F = sub(V, F, np.isin(F[:, 0], big))
    def cut(V, F, soft):
        for q in rings(V, F):
            c_, t, r = min(ends, key=lambda e: np.linalg.norm(e[0] - V[q].mean(0))); V[q] -= np.outer((V[q] - c_ + t * (-0.25 if root and root(c_) else 0.24)) @ t, t)
            for _ in range(soft): V[q] = V[q] * 0.5 + (np.roll(V[q], 1, 0) + np.roll(V[q], -1, 0)) * 0.25
        return V
    V = cut(V, F, 12); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - tris * len(items) / len(F)), agg=3); V, F = weld(V.astype(float), F, 5); F = outward(V, F); V = cut(V, F, 0); n = len(V); A, T = [V], [F]; NV = trimesh.Trimesh(V, F, process=False).vertex_normals; TV = cKDTree(V)
    def inside(x): w, j = TV.query(x, k=6); w = 1 / (w + 0.05); w /= w.sum(1)[:, None]; return (V[j] * w[..., None]).sum(1) - (NV[j] * w[..., None]).sum(1) * wall * 1.5                          # the inner wall follows the tube
    blood = []
    for q in rings(V, F):
        c_, t, r = min(ends, key=lambda e: np.linalg.norm(e[0] - V[q].mean(0))); m = V[q].mean(0); u = V[q] - m; u /= np.linalg.norm(u, axis=1)[:, None] + 1e-9; k = len(q); a = np.arange(k); b = np.roll(a, -1); e0, e1, e2 = V[q] - u * wall * 0.30 + t * wall * 0.22, V[q] - u * wall, inside(V[q] - t * 0.6 * min(1, r)); blood.append((e2 + t * 0.12 * min(1, r), t)); A += [e0, e1, e2]; w = [q, n + a, n + k + a, n + 2 * k + a]; n += 3 * k
        for x, y in zip(w[:-1], w[1:]): T += [np.c_[x[b], x[a], y[a]], np.c_[x[b], y[a], y[b]]]
    if cutname and blood:                                                                                   # the lumen is not an empty pipe
        bv, bf, n_ = [], [], 0
        for e_, t in blood: k = len(e_); a = np.arange(k); m = e_.mean(0); X = np.vstack([e_, m + (e_ - m) * 0.55 - t * 0.05, (m - t * 0.07)[None]]); b = np.roll(a, -1); g = np.vstack([np.c_[a, b, b + k], np.c_[a, b + k, a + k], np.c_[a + k, b + k, np.full(k, 2 * k)]]); g = g if (trimesh.Trimesh(X, g, process=False).face_normals @ t).sum() > 0 else g[:, ::-1]; bv.append(X); bf.append(g + n_); n_ += len(X)
        o.add('blood|M||Blood in the cut vessels', np.vstack(bv), np.vstack(bf), 10 ** 6, relax=0, turn=False)
    outer = len(F); V, F = np.vstack(A), np.vstack(T); names_ = [k for k in range(len(items)) if any(q[2] == k for q in P)]; seeds = [np.vstack([np.vstack([q[0], q[0][q[1]].mean(1)]) for q in P if q[2] == k]) for k in names_]; walls = np.arange(len(F)) >= outer
    V, F, who, came = shared(V, F, seeds, near=3 * blend) if len(seeds) > 1 else (V, F, np.zeros(len(F), int), np.arange(len(F))); who = np.array(names_)[who]
    if cutname: who[walls[came]] = -1
    NF = np.array(trimesh.Trimesh(V, F, process=False).vertex_normals); full = cKDTree(V); edge_ = np.zeros(len(V), int); lo_, hi_ = np.full(len(V), 99), np.full(len(V), -99); np.minimum.at(lo_, F.ravel(), np.repeat(who, 3)); np.maximum.at(hi_, F.ravel(), np.repeat(who, 3))
    print('  ', items[0][0], 'pieces', len(P), 'open ends', len(ends), 'triangles', len(F))
    for i, (n, _, _) in enumerate(items):
        if (who == i).any(): q = o.add(n, *sub(V, F, who == i), 10 ** 6, relax=0, turn=False); u = np.unique(F[who == i]); q['Nf'] = np.where((lo_[u] >= 0) & (lo_[u] != hi_[u]))[0], NF[u]
    if cutname and (who == -1).any(): o.add(cutname, *sub(V, F, who == -1), 10 ** 6, relax=0, turn=False)
def tube(a, b, r0, r1, bend=(0, 0, 0), k=24, n=20, cuff=None):
    """An open tube from a to b, bowed a little. cuff: where along it (0 to 1) it flares into the wall it comes from."""
    a, b, t = np.asarray(a, float), np.asarray(b, float), np.linspace(0, 1, n)[:, None]; C = a + (b - a) * t + np.asarray(bend, float) * (4 * t * (1 - t)); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; u = np.cross(T, [0, 0, 1.0] if abs(T[0, 2]) < 0.8 else [0, 1.0, 0]); u /= np.linalg.norm(u, axis=1)[:, None]; w = np.cross(T, u); h = np.arange(k) * 2 * np.pi / k
    r = (r0 + (r1 - r0) * t + (0.20 * np.exp(-((t - cuff) / 0.14) ** 2) if cuff else 0))[:, None]; V = (C[:, None] + r * (u[:, None] * np.cos(h)[None, :, None] + w[:, None] * np.sin(h)[None, :, None])).reshape(-1, 3); i, j = np.meshgrid(np.arange(n - 1), np.arange(k), indexing='ij'); p, q = (i * k + j).ravel(), (i * k + (j + 1) % k).ravel(); return V, np.vstack([np.c_[p, q, p + k], np.c_[q, q + k, p + k]])
CUT = 'cut|M||Cut end of vessel'
NOTCH = (np.array([2.95, 114.55, 4.75]), np.array([-0.62, -0.74, 0.27]) / np.linalg.norm([-0.62, -0.74, 0.27]))      # where it lies on the lesser curvature, and the way the axis runs there
def line(P, n):
    """A smooth line through points, with whatever numbers go with them."""
    from scipy.interpolate import CubicSpline
    P = np.asarray(P, float); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, :3], axis=0), axis=1))]; return CubicSpline(t / t[-1], P)(np.linspace(0, 1, n))
# The stomach of the atlas is a balloon 9 cm across without a notch. This one is a J: x, y, z of its axis (cm) and its half width.
GASTER = [(5.3, 121.6, 0.9, 1.55), (5.6, 120.2, 1.3, 2.55), (5.9, 118.3, 2.1, 2.85), (5.8, 116.3, 3.3, 2.70), (5.1, 114.3, 4.5, 2.35), (3.7, 112.75, 5.4, 1.88), (2.0, 112.1, 5.8, 1.86), (0.4, 112.4, 5.8, 1.52), (-0.7, 112.9, 5.6, 1.08), (-1.45, 113.15, 5.3, 0.78), (-2.0, 113.25, 5.05, 0.98), (-2.5, 113.3, 4.8, 0.92)]
def gaster(h, long=False):
    """The stomach as a field: distance to its surface on a grid of h cm, how far along the axis each point lies and at what angle round it. long: with the end of the gullet and the duodenal cap."""
    A = line(GASTER + ([(-3.3, 113.7, 4.5, 1.22), (-4.5, 114.1, 3.9, 1.28), (-5.7, 114.0, 3.2, 1.15)] if long else []), 220); C = line(([(0.55, 123.6, 0.4, 0.80), (0.65, 122.3, 0.8, 0.78)] if long else []) + [(0.95, 121.0, 1.3, 0.80), (1.5, 120.2, 1.5, 0.86), (2.6, 119.5, 1.8, 1.05), (3.9, 119.0, 2.0, 1.3)], 60)
    fl = np.array([1, 1, 1 / 0.86]); lo, hi = np.array([-7.4 if long else -4.2, 109.2, -3.0]), np.array([10.0, 124.6, 9.6]); ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    def swept(L):
        d, w = np.full(len(G), 99.0), np.zeros(len(G), 'i2')
        for k_, (x, y, z, r) in enumerate(L): e = np.sqrt(((G - [x, y, z]) ** 2 * fl ** 2).sum(1)) - r; q = e < d; d[q] = e[q]; w[q] = k_
        return d, w
    (a, w), (c, _) = swept(A), swept(C); k = np.maximum(0.55 - np.abs(a - c), 0) / 0.55; D = np.minimum(a, c) - k * k * 0.55 * 0.25; q = G * 0.55; D += 0.035 * np.sin(q[:, 0] * 2.1 + 1.3 * np.sin(q[:, 1])) * np.sin(q[:, 1] * 1.7 + q[:, 2])                                  # not turned on a lathe
    e = G - NOTCH[0]; t = e @ NOTCH[1]; D += 0.95 * np.exp(-(t / 0.42) ** 2 - ((e - t[:, None] * NOTCH[1]) ** 2).sum(1) / 1.5 ** 2)                                                                       # the angular notch
    T = np.gradient(A[:, :3], axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N_ = np.cross([0, 0, 1.0], T); N_ /= np.linalg.norm(N_, axis=1)[:, None]; v = G - A[w, :3]; return A, C, G, ax, lo, h, D, w, np.arctan2(v[:, 2], (v * N_[w]).sum(1))
def isosplit(V, F, phi):
    """Cuts the faces along the line where a value given at the corners is nought; which side each face is on. The two sides share their corners."""
    phi = np.where(np.abs(phi) < 1e-6, 1e-6, phi); pos = phi > 0; k = pos[F].sum(1); same = (k == 0) | (k == 3); keep = F[same]; side = list(pos[keep[:, 0]]); src_ = list(np.flatnonzero(same)); out, new, seen = [], [], {}; n = len(V)
    def cut_(a, b):
        key = (min(a, b), max(a, b))
        if key not in seen: t = phi[a] / (phi[a] - phi[b]); seen[key] = n + len(new); new.append(V[a] + (V[b] - V[a]) * t)
        return seen[key]
    for i_ in np.flatnonzero(~same):
        f = F[i_]; src_ += [i_] * 3; one = pos[f].sum() == 1; i = int(np.where(pos[f] == one)[0][0]); a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; p, q = cut_(a, b), cut_(a, c); out += [(a, p, q), (p, b, c), (p, c, q)]; side += [one, not one, not one]
    return np.vstack([V, np.array(new).reshape(-1, 3)]), np.vstack([keep, np.array(out, int).reshape(-1, 3)]), np.array(side, bool), np.array(src_)
def shared(V, F, seeds, only=None, soft=16, near=1.2):
    """One surface shared out among the point clouds it lies nearest to, cut along a smooth line and not from triangle to triangle. Returns V, F, whose each face is, and the face it came from. only: the faces that may be cut."""
    D = np.array([cKDTree(q).query(V)[0] for q in seeds]).T; D = np.clip(D - D.min(1)[:, None], 0, near); D = smooth(D, F, soft, 0.5); who = np.full(len(F), -1); came = np.arange(len(F)); only = np.ones(len(F), bool) if only is None else only
    for i in range(len(seeds)):                                                                             # what is nearer to i than to all others, out of what is left
        rest = np.delete(D, i, 1).min(1); free = only[came] & (who < 0); V2, f2, side, s_ = isosplit(V, F[free], rest - D[:, i]); q = len(V2) - len(V)
        if q:                                                                                               # values at the new corners
            ix = np.zeros((q, 2), int); tr = cKDTree(V); d_, ix = tr.query(V2[len(V):], k=2); w = 1 / (d_ + 1e-9); D = np.vstack([D, (D[ix] * w[..., None]).sum(1) / w.sum(1)[:, None]])
        came = np.r_[came[~free], came[free][s_]]; who = np.r_[who[~free], np.where(side, i, -1)]; F = np.vstack([F[~free], f2]); V = V2
    left = only[came] & (who < 0); who[left] = D[F[left]].mean(1).argmin(1); return V, F, who, came
def swept(G, L, flat=(1, 1, 1)):
    """Distance from each point to a string of balls (x, y, z, r)."""
    d = np.full(len(G), 99.0)
    for x, y, z, r in L: d = np.minimum(d, np.sqrt((((G - [x, y, z]) * flat) ** 2).sum(1)) - r)
    return d
def melt(a, b, k): x = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - x * x * k * 0.25
def moulded(paths, body=None, h=0.08, blend=0.4, tris=5000, rounds=6):
    """Tubes along lines of (x, y, z, r), melted into each other and into a closed body."""
    from skimage.measure import marching_cubes
    from scipy.ndimage import gaussian_filter, distance_transform_edt as edt
    L = [line(q, 160) for q in paths]; al = np.vstack([q[:, :3] for q in L] + ([body[0]] if body else [])); lo, hi = al.min(0) - 2, al.max(0) + 2; ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3); n = [len(a) for a in ax]; D = None
    if body: inn = RayMeshIntersector(trimesh.Trimesh(*body, process=False)).contains_points(G).reshape(n); D = gaussian_filter((edt(~inn) - edt(inn)).astype('f4') * h, 1.0).ravel()
    for q in L: d = swept(G, q); D = d if D is None else melt(D, d, blend)
    V, F, _, _ = marching_cubes(gaussian_filter(D.reshape(n), 0.8), 0.0, spacing=(h,) * 3); V, F = weld(V + lo, F, 4); c = trimesh.graph.connected_components(np.vstack([F[:, :2], F[:, 1:]]), min_len=1); V, F = sub(V, F, np.isin(F[:, 0], max(c, key=len))); V = smooth(V, F, rounds, 0.5, -0.52); F = outward(V, F)
    V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - tris / len(F)), agg=3); return V.astype(float), F
def window(o):
    """The lone stomach, opened: a window in its front wall, the wall's cut edge, the folds (rugae) of its lining; the ends of the gullet and the duodenal cap cut across."""
    from skimage.measure import marching_cubes
    from scipy.ndimage import gaussian_filter, map_coordinates
    A, C, G, ax, lo, h, D, w, th = gaster(0.10, True); n = [len(x) for x in ax]; s_ = w / 219.0; long_ = np.clip((s_ - 0.02) / 0.1, 0, 1); amp = np.interp(s_, [0, 0.08, 0.42, 0.56, 0.66, 1], [0.20, 0.36, 0.36, 0.20, 0.10, 0.04]); fold = 0.5 + 0.5 * np.sin(12 * th + 1.5 * np.sin(s_ * 22) + 0.9 * np.sin(s_ * 47 + 2 * th)); wall = 0.30 + amp * fold ** 1.7
    win = 1.7 * (1 - np.sqrt(((s_ - 0.315) / 0.165) ** 2 + ((th - np.pi / 2) / 0.72) ** 2)); win = np.where(G[:, 2] < A[w, 2], -2, win); up, cap = np.minimum(G[:, 1] - 122.9, 2.1 - G[:, 0]), -(G[:, 0] + 5.0)                    # what is taken away: the window, and both ends
    f = lambda x: gaussian_filter(x.reshape(n), 0.9); D, In, W_, U_, K_ = f(D), f(-(D + wall)), f(win), f(up), f(cap); S_ = np.maximum.reduce([D, In, W_, U_, K_]); V, F, _, _ = marching_cubes(S_, 0.0, spacing=(h,) * 3); V, F = weld(V + lo, F, 4); L = trimesh.graph.connected_components(np.vstack([F[:, :2], F[:, 1:]]), min_len=1); big = max(L, key=len); V, F = sub(V, F, np.isin(F[:, 0], big)); V = smooth(V, F, 3, 0.5, -0.52); F = outward(V, F); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - 44000 / len(F)), agg=7); V = V.astype(float)
    at_ = lambda x, v: map_coordinates(x, ((v - lo) / h).T, order=1, mode='nearest'); E_ = np.maximum.reduce([W_, U_, K_])
    V, F, side, _ = isosplit(V, F, at_(D, V) - np.maximum(at_(E_, V), at_(In, V))); kind = np.where(side, 0, 9); rest = F[~side]; V, f2, s2, _ = isosplit(V, rest, at_(E_, V) - at_(In, V)); F = np.vstack([F[side], f2]); kind = np.r_[np.zeros(side.sum(), int), np.where(s2, 2, 1)]; ce = V[F].mean(1)
    NF = np.array(trimesh.Trimesh(V, F, process=False).vertex_normals); full = cKDTree(V); T = np.gradient(A[:, :3], axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; at = cKDTree(A[:, :3]).query(ce)[1]; k = len(line(GASTER, 220)); L1 = np.linalg.norm(np.diff(np.array(GASTER)[:, :3], axis=0), axis=1).sum(); end = int(219 * L1 / np.linalg.norm(np.diff(A[:, :3], axis=0), axis=1).sum())
    ax_c = np.array([-0.86, 0.50, -0.12]); cardia = ((ce - [2.75, 119.45, 1.8]) @ ax_c > 0) & (ce[:, 0] < 3.5) & (ce[:, 1] > 118.2); who = np.select([cardia & (ce[:, 1] > 120.9), cardia, at > end + 6, at > end * 0.885, at > end * 0.60, (ce[:, 1] > 120.35)], [0, 1, 2, 3, 4, 5], 6); names = ('Abdominal esophagus', 'Cardia', 'Duodenal cap', 'Pylorus', 'Pyloric antrum', 'Fundus of stomach', 'Body of stomach')
    notch = (np.linalg.norm(ce - NOTCH[0], axis=1) < 1.9) & (np.abs((ce - NOTCH[0]) @ NOTCH[1]) < 0.75); who[notch] = 7; names += ('Angular notch (incisura angularis)',)
    for i, nm in enumerate(names):
        g = (kind == 0) & (who == i)
        if g.sum() < 12: raise SystemExit('no ' + nm)
        q = o.add(f'opened|M||{nm}', *sub(V, F, g), 10 ** 6, relax=0, turn=False); u = np.unique(F[g]); q['Nf'] = np.arange(len(u)), NF[u]
    o.add('mucosa|M||Rugae of the stomach', *sub(V, F, kind == 1), 10 ** 6, relax=0, turn=False); o.add('cut|M||Cut wall of stomach', *sub(V, F, kind == 2), 10 ** 6, relax=0, turn=False); print('   opened stomach', [(names[i][:9], int(((kind == 0) & (who == i)).sum())) for i in range(8)], 'lining', int((kind == 1).sum()), 'cut', int((kind == 2).sum()))
def stomach(o, tris, vessels=True):
    """Fundus above the cardia, body, the notch (incisura angularis), antrum, pyloric canal and ring; the gastric and gastro-omental vessels along its curvatures."""
    from skimage.measure import marching_cubes
    from scipy.ndimage import gaussian_filter
    A, C, G, ax, lo, h, D, _, _ = gaster(0.11)
    V, F, _, _ = marching_cubes(gaussian_filter(D.reshape([len(x) for x in ax]), 1.1), 0.0, spacing=(h,) * 3); V, F = weld(V + lo, F, 4); V = smooth(V, F, 10, 0.5, -0.52); F = outward(V, F); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - tris / len(F)), agg=3); V = V.astype(float); NF = np.array(trimesh.Trimesh(V, F, process=False).vertex_normals); full = cKDTree(V)
    T = np.gradient(A[:, :3], axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    def halves(part, at, n, near=None, wide=99):                                                                     # one piece cut in two by a plane, to the hair; near: only round this place
        v, f = part; at, n = np.asarray(at, float), np.asarray(n, float); g = np.ones(len(f), bool) if near is None else (np.linalg.norm(v[f].mean(1) - at, axis=1) < near) & (v[f].mean(1)[:, 0] < wide)
        a_ = trimesh.intersections.slice_faces_plane(v, f[g], n, at)[:2]; b_ = trimesh.intersections.slice_faces_plane(v, f[g], -n, at)[:2]; b_ = (np.vstack([b_[0], v]), np.vstack([b_[1], f[~g] + len(b_[0])])); return weld(*a_, 4), weld(*b_, 4)
    pyl, rest = halves((V, F), A[194, :3], T[194], 3.0); ant, rest = halves(rest, A[132, :3], T[132], 5.5); car, rest = halves(rest, [2.75, 119.45, 1.8], [-0.86, 0.50, -0.12], 4.2, 3.5); fun, bod = halves(rest, [5.5, 120.35, 1.3], [0, 1, 0])
    if o is None: return V, F
    def opened(part, at, n):                                                                                # a clean cut end: a pale ring of wall round a dark hollow
        n = np.asarray(n, float) / np.linalg.norm(n); v, f = trimesh.intersections.slice_faces_plane(*part, -n, at)[:2]; v, f = weld(v, f, 4); L_ = max(rings(v, f), key=lambda q: ((v[q].mean(0) - at) @ n) - 9 * (np.abs((v[q] - at) @ n).max() > 0.02)); m_ = v[L_].mean(0); k = len(L_); a_ = np.arange(k); b_ = np.roll(a_, -1); r1 = m_ + (v[L_] - m_) * 0.72; r2 = r1 - n * 0.55; W_ = np.vstack([v[L_], r1]); cut_ = (W_, np.vstack([np.c_[b_, a_, a_ + k], np.c_[b_, a_ + k, b_ + k]])); cut_ = cut_ if (trimesh.Trimesh(*cut_, process=False).face_normals @ n).sum() > 0 else (cut_[0], cut_[1][:, ::-1])
        X_ = np.vstack([r1, r2, r2.mean(0)[None]]); g = np.vstack([np.c_[b_, a_, a_ + k], np.c_[b_, a_ + k, b_ + k], np.c_[b_ + k, a_ + k, np.full(k, 2 * k)]]); g = g if (trimesh.Trimesh(X_, g, process=False).face_normals[-k:] @ n).sum() > 0 else g[:, ::-1]; return (np.vstack([v, X_]), np.vstack([f, g + len(v)]), len(v)), cut_
    for n, q in (('cardia', car), ('fundus', fun), ('body', bod), ('antrum', ant), ('pylorus', pyl)):                 # each must be one piece
        L_ = trimesh.graph.connected_components(np.vstack([q[1][:, :2], q[1][:, 1:]]), min_len=1); assert max(len(x) for x in L_) > 0.985 * sum(len(x) for x in L_), n
    c0, p0 = C[9, :3], A[212, :3]; car, k1 = opened(car, c0, C[9, :3] - C[14, :3]); pyl, k2 = opened(pyl, p0, T[212]); own_ = {'Cardia': car[2], 'Pylorus': pyl[2]}; car, pyl = car[:2], pyl[:2]
    o.add('cut|M||Cut end of stomach', np.vstack([k1[0], k2[0]]), np.vstack([k1[1], k2[1] + len(k1[0])]), 10 ** 6, relax=0, turn=False)
    for n, (v, f) in (('Cardia', car), ('Fundus of stomach', fun), ('Body of stomach', bod), ('Pyloric antrum', ant), ('Pylorus', pyl)): q = o.add(f"stomach|M|{'FMA7148' if n[0] == 'B' else ''}|{n}", v, f, 10 ** 6, relax=0, turn=False); d_, j_ = full.query(v, k=3); w_ = 1 / (d_ + 1e-4); m_ = (NF[j_] * w_[..., None]).sum(1); q['Nf'] = np.arange(own_.get(n, len(v))), m_ / np.linalg.norm(m_, axis=1)[:, None]
    if not vessels: return V, F
    z = np.array([0, 0, 1.0]); S_ = np.cross(z, T); S_ /= np.linalg.norm(S_, axis=1)[:, None]; S_ *= np.where((S_ @ [1, 0, 0])[:, None] * 0 + 1 > 0, 1, 1); tree, NV = cKDTree(V), NF
    lesser = np.sign(((np.array([2.2, 116.0, 3.5]) - A[110, :3]) @ S_[110])) * S_; rng = np.random.default_rng(7)
    def lay(P, lift):                                                                                       # bring a line onto the surface
        P = np.asarray(P, float)
        for _ in range(3): j = tree.query(P)[1]; P = V[j] * 0.5 + (P - NV[j] * ((P - V[j]) * NV[j]).sum(1)[:, None]) * 0.5
        P = P + NV[tree.query(P)[1]] * lift; k = np.ones(5) / 5; return np.c_[[np.convolve(np.r_[[p[0]] * 2, p, [p[-1]] * 2], k, 'valid') for p in P.T]].T
    def rope(P, r0, r1, k=7):
        n = len(P); t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9; u = np.cross(t, [0.3, 0.2, 1.0]); u /= np.linalg.norm(u, axis=1)[:, None] + 1e-9; w = np.cross(t, u); a_ = np.arange(k) * 2 * np.pi / k; r = np.linspace(r0, r1, n)[:, None, None]; W_ = (P[:, None] + r * (u[:, None] * np.cos(a_)[None, :, None] + w[:, None] * np.sin(a_)[None, :, None])).reshape(-1, 3); i, j = np.meshgrid(np.arange(n - 1), np.arange(k), indexing='ij'); p, q = (i * k + j).ravel(), (i * k + (j + 1) % k).ravel(); return W_, np.vstack([np.c_[p, q, p + k], np.c_[q, q + k, p + k]])
    def tree_of(side, s0, s1, off, r0, twigs, reach):
        ix = np.arange(int(s0 * 219), int(s1 * 219), 2); base = A[ix, :3] + side[ix] * (A[ix, 3:] + 0.1); base = base + z * off; main = lay(base, r0 * 0.7); out = [rope(main, r0, r0 * 0.55, 9)]
        for m in np.linspace(3, len(ix) - 4, twigs).astype(int):
            for f in (1, -1):
                n = 13; g = np.linspace(0, reach * (0.75 + 0.5 * rng.random()), n); c = A[np.clip(ix[m] + (np.linspace(0, 9, n) * (rng.random() - 0.5) * 2).astype(int), 0, 219)]; sd = side[ix[m]]; p = c[:, :3] + c[:, 3:] * (sd * np.cos(g)[:, None] + z * f * 0.86 * np.sin(g)[:, None]); p[0] = main[m]; p += rng.normal(0, 0.05, p.shape) * np.linspace(0, 1, n)[:, None]; p = lay(p, 0.02); p[0] = main[m]; out.append(rope(p, r0 * 0.5, 0.018, 5))
                e = p[6]; g2 = p[6:] + np.linspace(0, 0.75, 7)[:, None] * T[ix[m]] * (1 if rng.random() > 0.5 else -1); g2 = lay(g2, 0.02); g2[0] = e; out.append(rope(g2, r0 * 0.3, 0.014, 5))
        n = np.cumsum([0] + [len(v) for v, _ in out]); return np.vstack([v for v, _ in out]), np.vstack([f_ + k_ for (_, f_), k_ in zip(out, n)])
    for key, nm, dz, r in (('arteries', 'arteries', 0.0, 0.085), ('veins', 'veins', -0.24, 0.105)):
        for n, sd, s0, s1, tw, rc in ((f'Left and right gastric {nm}', lesser, 0.26, 0.90, 8, 0.85), (f'Left and right gastro-omental {nm}', -lesser, 0.14, 0.88, 13, 0.95)): o.add(f'{key}|M||{n}', *tree_of(sd, s0, s1, dz, r, tw if nm == 'arteries' else tw - 2, rc), 10 ** 6, relax=0, turn=False)
    return V, F
def grooves(o, v, h=0.09, reach=0.42):
    """The chambers of the atlas do not touch everywhere (a slit beside the anterior descending artery showed right through the heart). What lies between two of them within reach is filled, and it is fat, as in life."""
    from skimage.measure import marching_cubes
    from scipy.ndimage import distance_transform_edt as edt, gaussian_filter
    C = [whole(*v(rx), 12) for rx in ('Right_ventricle', 'Left_ventricle', 'Right_atrium', 'Left_atrium')]; al = np.vstack([a for a, _ in C]); lo, hi = al.min(0) - 1, al.max(0) + 1; ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3); S = np.zeros(len(G), bool)
    for a, b in C: S |= RayMeshIntersector(trimesh.Trimesh(a, outward(a, b), process=False)).contains_points(G)
    S = S.reshape([len(a) for a in ax]); out = edt(~S) * h; fat = edt(out < reach) * h - reach                 # closed: grown by reach, then shrunk by it
    V, F, _, _ = marching_cubes(gaussian_filter(-fat, 1.0), 0.0, spacing=(h,) * 3); V, F = weld(V + lo, F, 4); V = smooth(V, F, 8, 0.5, -0.52); F = outward(V, F); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - 15000 / len(F)), agg=3); V = V.astype(float); N = np.array(trimesh.Trimesh(V, F, process=False).vertex_normals)
    d = np.sort([cKDTree(np.vstack([np.vstack([q['V'], q['V'][q['F']].mean(1)]) for q in o.P if q['name'].startswith(k)])).query(V)[0] for k in ('rv', 'lv', 'ra', 'la')], 0); d = smooth(d.T, F, 3, 0.5); V = V - N * (0.02 + 0.22 * np.exp(-(d[:, :1] / 0.13) ** 2))             # its rim dives under the muscle: no edge to be seen
    V, F, keep, _ = isosplit(V, F, reach * 1.5 - d[:, 1]); o.add('fat|M||Fat in the grooves of the heart', *sub(V, F, keep), 10 ** 6, relax=0, turn=False)
def heart():
    o = Organ('heart'); v = lambda rx: mesh('ves', rx)
    for n, rx, t in (('rv|R|FMA7274-rv', 'Right_ventricle', 15000), ('lv|L|FMA7274-lv', 'Left_ventricle', 15000)): o.add(n, *v(rx), t, relax=3, turn=False)
    # The auricles are named pieces of their atria; the last centimetre of the atlas's right atrium is a caval sleeve and is named so. One surface, cut by planes: no gap can open.
    for n, src_, t, at, ax_ in (('ra|R', 'Right_atrium', 12000, (0, 131.6, 4.5), (0.35, 0.35, 0.87)), ('la|L', 'Left_atrium', 8000, (4.6, 131.4, 0.9), (0.50, -0.05, 0.86))):
        V, F = v(src_); V = smooth(V, F, 3, 0.5, -0.52); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - t / len(F)), agg=3); V = V.astype(float); sd = 'Right' if n[-1] == 'R' else 'Left'
        V, F, ear, _ = isosplit(V, F, (V - at) @ np.array(ax_)); cava = np.zeros(len(F), bool)
        if sd == 'Right': V, F, up, s_ = isosplit(V, F, np.minimum((V - [-1.6, 133.35, 1.9]) @ [0.10, 0.99, 0.05], (4.0 - V[:, 2]))); ear = ear[s_] & ~up; cava = up; u = np.unique(F[up]); q = np.clip((V[u, 1] - 133.6) / 0.8, 0, 1); q = 1 - 0.14 * q * q * (3 - 2 * q); V[u, 0] = -1.62 + (V[u, 0] + 1.62) * q; V[u, 2] = 1.80 + (V[u, 2] - 1.80) * q          # it narrows into the vein
        NF = np.array(trimesh.Trimesh(V, F, process=False).vertex_normals)
        for g, nm in ((~ear & ~cava, f"{n}|FMA7274-{n[:2]}|{sd} atrium"), (ear, f'{n}||{sd} auricle'), (cava, 'svc|M|FMA4720|Superior vena cava')):
            if g.any(): q = o.add(nm, *sub(V, F, g), 10 ** 6, relax=0, turn=False); q['Nf'] = np.arange(len(q['V'])), NF[np.unique(F[g])]
    grooves(o, v)
    vessel(o, [('aorta|M|FMA3736|Ascending aorta', 'Ascending_aorta', None), ('aorta|M|FMA3768|Arch of aorta', 'Aortic_arch', None), ('aorta|M|FMA3784|Descending thoracic aorta', 'Thoracic_aorta', (1, 124.9, True)), *[('aorta|M|FMA3784|Descending thoracic aorta', tube(np.array(p) + [0.2 * d, 0, -0.3], np.array(p) + [2.5 * d, 0.45, -0.75], 0.20, 0.15, (0, 0.05, -0.30), k=14), None) for p in ((2.05, 133.6, -3.6), (1.85, 131.4, -3.5), (1.6, 129.2, -3.1), (1.35, 127.1, -2.5)) for d in (1, -1)], ('aorta|M|FMA3932|Brachiocephalic trunk', 'Brachiocephalic_trunk', None), ('aorta|M||Right common carotid artery', 'Right_common_carotid_artery', (1, 143.4, False)), ('aorta|M||Right subclavian artery', 'Right_subclavian_artery', (0, -3.6, True)), ('aorta|M|FMA4058|Left common carotid artery', 'Left_common_carotid_artery', (1, 143.4, False)), ('aorta|M|FMA4694|Left subclavian artery', 'Left_subclavian_artery', (0, 4.6, False))], 0.16, 850, root=lambda c: c[1] < 132.5 and c[2] > 0, cutname=CUT)
    vessel(o, [('pulmonaryArtery|M|FMA66326|Pulmonary trunk', 'Pulmonary_trunk', None), ('pulmonaryArtery|M||Right pulmonary artery', 'Right_pulmonary_artery', None), ('pulmonaryArtery|M||Left pulmonary artery', 'Left_pulmonary_artery', (1, 131.6, True)), ('pulmonaryArtery|M||Bifurcation of pulmonary trunk', 'Bifurcation_of_pulmonary_trunk', None),
        ('pulmonaryArtery|M||Right pulmonary artery, upper branch', tube((-2.6, 133.6, -0.7), (-5.2, 135.3, -0.5), 0.52, 0.40, (0, 0.15, 0)), None), ('pulmonaryArtery|M||Right pulmonary artery, lower branch', tube((-2.6, 133.4, -0.8), (-5.4, 132.1, -1.5), 0.62, 0.48, (-0.1, 0.2, 0)), None), ('pulmonaryArtery|M||Left pulmonary artery, upper branch', tube((5.2, 134.6, -1.6), (7.2, 136.3, -1.3), 0.50, 0.38, (0.1, 0, 0)), None)], 0.12, 1500, root=lambda c: c[1] < 133.5 and c[2] > 3, cutname=CUT); la = cKDTree(v('Left_atrium')[0]); pv = []                                     # the atlas has two overlapping stumps for each pulmonary vein: here a trunk from its opening along its course, and its two first tributaries
    for sd, t, a, b, u, w in (('L', 'Left superior', (3.6, 131.5, -1.3), (5.7, 132.1, -1.0), (7.2, 133.2, -0.4), (7.4, 131.6, -0.7)), ('L', 'Left inferior', (3.3, 129.6, -2.0), (5.4, 129.0, -2.5), (7.1, 129.4, -3.0), (6.8, 127.9, -3.3)),
                              ('R', 'Right superior', (-0.5, 130.8, -0.9), (-3.0, 131.8, -1.1), (-4.7, 133.0, -0.6), (-5.0, 131.5, -0.6)), ('R', 'Right inferior', (0.7, 129.8, -1.3), (-2.5, 129.4, -2.9), (-4.2, 129.8, -3.6), (-4.0, 128.3, -3.8))):
        pv += [(f'pulmonaryVeins|{sd}||{t} pulmonary vein', tube(a, b, 0.60, 0.52), None)] + [(f'pulmonaryVeins|{sd}||{t} pulmonary vein', tube(np.array(a) * 0.12 + np.array(b) * 0.88, e, 0.40, 0.29, (0, 0.08, 0)), None) for e in (u, w)]
    vessel(o, pv, 0.07, 800, h=0.05, blend=0.30, root=lambda c: la.query(c)[0] < 0.35, cutname=CUT)
    vessel(o, [('svc|M|FMA4720|Superior vena cava', 'Superior_vena_cava', None), ('svc|M||Right brachiocephalic vein', 'Right_brachiocephalic_vein', None), ('svc|M||Left brachiocephalic vein', 'Left_brachiocephalic_vein', None), ('svc|M||Azygos vein', 'Azygos_vein', (1, 133.6, True))], 0.10, 1700, root=lambda c: c[1] < 135 and abs(c[0] + 1.6) < 1.2, cutname=CUT); vessel(o, [('ivc|M|FMA10951', r'Inferior_vena_cava_\(thoracic_part\)', (1, 122.6, True))], 0.10, 2600, root=lambda c: c[1] > 124, cutname=CUT)
    for n, rx in (('FMA3802', 'Right_coronary_artery'), ('', 'Right_inferolateral_branch_of_right_coronary_artery'), ('FMA50040', 'Left_coronary_artery'), ('FMA3862', 'Anterior_interventricular_artery'), ('FMA3895', 'Circumflex_artery_of_heart'), ('', 'Septal_branches_of_anterior_interventricular_artery')): o.add('coronaryArteries|M|' + n + '|' + title(rx).replace('Anterior interventricular artery', 'Left anterior descending artery').replace('Circumflex artery of heart', 'Left circumflex artery').replace('Right inferolateral branch of right coronary artery', 'Posterolateral branch of right coronary artery').replace('Septal branches of anterior interventricular artery', 'Septal perforators'), *v(rx), 5200, relax=1)
    o.add('coronaryArteries|M|FMA3802|Right coronary artery', *tube((0.95, 132.95, 2.7), (0.44, 133.2, 4.32), 0.25, 0.20, (-0.06, 0.05, 0), k=16), 10 ** 6, relax=0, turn=False)          # the atlas's begins just off the aorta
    for n, rx in (('FMA4706', 'Coronary_sinus'), ('FMA4707', 'Great_cardiac_vein'), ('FMA4713', 'Middle_cardiac_vein'), ('', 'Inferior_vein_of_left_ventricle.*')): o.add('cardiacVeins|M|' + n + '|' + title(rx.rstrip('.*')), *v(rx), 4600, relax=1)
    o.add('tricuspid|M|FMA7234', *v('(Inferior|Septal|Anterior|Superior)_leaflet_of_right_atrioventricular_valve'), 4500, relax=1); o.add('mitral|M|FMA7235', *v('(Posterior|Anterior)_leaflet_of_left_atrioventricular_valve'), 3200, relax=1); o.add('pulmonary|M|FMA7246', *v('.*_leaflet_of_pulmonary_valve'), 2600, relax=1); o.add('aorticValve|M|FMA7236', *v('(Left|Right|Non-)_?coronary_leaflet'), 1800, relax=1, fine=1800)
    for n, rx in (('R|FMA7260', 'Anterior_papillary_muscle_of_right_ventricle'), ('R|FMA7261', 'Inferior_papillary_muscle_of_right_ventricle'), ('R|FMA7262', 'Septal_papillary_muscle_of_right_ventricle'), ('L|', 'Inferior_papillary_muscle_of_left_ventricle')): o.add('papillary|' + n + '|' + title(rx), *v(rx), 900, relax=2)
    rng = np.random.default_rng(3); VC, FC, n_ = [], [], 0                                                    # a collar of fat where each great vessel leaves the heart
    for rx, ok in (('Pulmonary_trunk', lambda c: c[1] < 133.5 and c[2] > 3), ('Ascending_aorta', lambda c: c[1] < 132.5)):
        c, t, r_ = next((c, t, r_) for c, t, r_, _ in loops(*v(rx)) if ok(c)); t = -np.asarray(t); u = np.cross(t, [0, 0, 1.0]); u /= np.linalg.norm(u); w = np.cross(t, u); k, m = 72, 16; a = np.arange(k) * 2 * np.pi / k; b = np.arange(m) * 2 * np.pi / m; lump = 1 + 0.22 * np.sin(3 * a + 1) + 0.10 * np.sin(7 * a + 2.4); d = u * np.cos(a)[:, None] + w * np.sin(a)[:, None]
        X = (c - t * 0.06 + d * (r_ - 0.02))[:, None] + 0.17 * lump[:, None, None] * (d[:, None] * np.cos(b)[None, :, None] + t * np.sin(b)[None, :, None] * 2.1); i, j = np.meshgrid(np.arange(k), np.arange(m), indexing='ij'); i, j = i.ravel(), j.ravel(); g = lambda x, y: (x % k) * m + y % m; VC.append(X.reshape(-1, 3)); FC.append(np.vstack([np.c_[g(i, j), g(i + 1, j), g(i + 1, j + 1)], np.c_[g(i, j), g(i + 1, j + 1), g(i, j + 1)]]) + n_); n_ += k * m
    o.add('fat|M||Fat at the roots of the great vessels', np.vstack(VC), np.vstack(FC), 10 ** 6, relax=0)
    ch = {k: cKDTree(next(q['V'] for q in o.P if q['name'].startswith(k + '|'))) for k in ('rv', 'lv', 'ra', 'la')}; ch.update({k: cKDTree(np.vstack([q['V'] for q in o.P if q['name'].startswith(k + '|')])) for k in ('ra', 'la')}); cv = [q for q in o.P if re.match('coronaryArteries|cardiacVeins', q['name'])]; Q, B = [], []
    for q in cv:                                                                                    # how thick the vessel is at each corner: across to the far wall
        N = np.array(trimesh.Trimesh(q['V'], q['F'], process=False).vertex_normals); R = RayMeshIntersector(trimesh.Trimesh(q['V'], q['F'], process=False)); loc, ri, _ = R.intersects_location(q['V'] - N * 0.004, -N, multiple_hits=False); t = np.zeros(len(N)); t[ri] = np.linalg.norm(loc - q['V'][ri], axis=1) / 2; Q.append(q['V']); B.append(np.clip((smooth(t[:, None], q['F'], 8, 0.5)[:, 0] - 0.075) / 0.07, 0, 1))
    TV, BV = cKDTree(np.vstack(Q)), np.concatenate(B); GR = cKDTree(next(q['V'] for q in o.P if q['name'].startswith('fat|M||Fat in the grooves'))); print('   main coronary vessels carry fat:', round(float(BV.mean()), 2))
    def fat(name, V, N):
        k = name.split('|')[0]
        if k in ch:
            d, j = TV.query(V, k=4); a = np.maximum((np.exp(-(d / 0.62) ** 2) * BV[j]).max(1), 0.62 * np.exp(-(d[:, 0] / 0.13) ** 2)); up = k in ('ra', 'la'); g = np.min([ch[x].query(V)[0] for x in (('rv', 'lv') if up else ('ra', 'la'))], 0); return np.clip(np.maximum(np.maximum(a, 0.95 * np.exp(-(g / (0.45 if up else 0.85)) ** 2)), 0.9 * np.exp(-(np.min([ch[x].query(V)[0] for x in ch if x != k], 0) / 0.45) ** 2) * (GR.query(V)[0] < 0.5)), 0, 1)
        if k in ('aorta', 'pulmonaryArtery', 'svc', 'ivc'): d = np.min([ch[x].query(V)[0] for x in ch], 0); return 0.75 * np.exp(-(d / 0.9) ** 2)
        return np.zeros(len(V))
    o.bake(fat=fat, far=2.2, reach=0.40, inner='tricuspid|mitral|pulmonary\\||aorticValve|papillary');
    for q in o.P:                                                                                           # the root of a vessel lies in fat, not in a black crack
        if re.match('aorta|pulmonaryArtery|svc|ivc|pulmonaryVeins', q['name']): q['C'][:, 0] = 0.58 + 0.42 * q['C'][:, 0]
        if q['name'].startswith('fat'): q['C'][:, 0] = 0.45 + 0.55 * q['C'][:, 0]
    o.write()
# What the packs called their parts before: the same key and side nearest by keeps its FMA number, and a few shapes the atlas does not have are taken from there.
OLD = {}
def old(organ):
    if organ in OLD: return OLD[organ]
    import gzip, os
    m = json.load(open(f'{OLDDIR}/manifest.json')); e = next(o for o in m['organs'] if o['id'] == organ); b = gzip.open(f"{OLDDIR}/{os.path.basename(e['url'])}").read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]; out = []
    def acc(i): q = J['accessors'][i]; v = J['bufferViews'][q['bufferView']]; dt = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[q['componentType']]; c = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[q['type']]; o_ = v.get('byteOffset', 0) + q.get('byteOffset', 0); z = np.dtype(dt).itemsize; st = v.get('byteStride') or c * z; raw = np.frombuffer(B, 'u1', (q['count'] - 1) * st + c * z, o_); raw = np.r_[raw, np.zeros(st - c * z, 'u1')].reshape(-1, st)[:, :c * z]; return np.frombuffer(raw.tobytes(), dt).reshape(-1, c)
    for nd in J['nodes']:
        if 'mesh' in nd: p = J['meshes'][nd['mesh']]['primitives'][0]; V = acc(p['attributes']['POSITION']) * np.array(nd.get('scale', [1, 1, 1])) + np.array(nd.get('translation', [0, 0, 0])); k = (nd['name'].split('|') + ['', ''])[:3]; out.append((k, *weld(V, acc(p['indices']).reshape(-1, 3).astype(int))))
    if organ != 'organ': M = onto(); out = [(k, V @ M[:3, :3].T + M[:3, 3], f) for k, V, f in out]                    # those packs stood in another frame
    OLD[organ] = out; return out
def shape(organ, key, side=None):
    P, F, o = [], [], 0
    for k, V, f in old(organ):
        if k[0] == key and (side is None or k[1] == side): P.append(V); F.append(f + o); o += len(V)
    return weld(np.vstack(P), np.vstack(F))
def number(organ, key, side, V):
    c = (V.min(0) + V.max(0)) / 2; q = [(np.linalg.norm((v.min(0) + v.max(0)) / 2 - c), k[2]) for k, v, _ in old(organ) if k[0] == key and k[1] == side]; d, f = min(q) if q else (9, ''); return f if d < 2.5 else ''
def whole(V, F, rounds=60, layers=14, most=400):
    """Close the holes of a surface and let the patch settle between its edges."""
    F = outward(V, F); d = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); have = {tuple(x) for x in d}; nx = {a: b for a, b in d if (b, a) not in have}; P, T, new = [V], [F], []; n = len(V)
    while nx:
        a = next(iter(nx)); L = []
        while a in nx: b = nx.pop(a); L.append(a); a = b
        if len(L) < 3 or len(L) > most: continue
        c = V[L].mean(0); k = layers; ids = [np.array(L)]; q = np.array(L)
        for t in np.linspace(0, 1, k)[1:-1]: P.append(V[q] * (1 - t) + c * t); ids.append(np.arange(n, n + len(q))); n += len(q)
        P.append(c[None]); ids.append(np.full(len(q), n)); n += 1
        for u, w in zip(ids[:-1], ids[1:]): u2, w2 = np.roll(u, -1), np.roll(w, -1); T += [np.c_[u2, u, w], np.c_[u2, w, w2]]
        new += [np.concatenate(ids[1:])]
    V2, F2 = np.vstack(P), np.vstack(T); F2 = F2[(F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])]; hold = np.ones(len(V2), bool)
    if new: hold[np.concatenate(new)] = False; V2 = smooth(V2, F2, rounds * 5, 0.9, None, hold); V2 = smooth(V2, F2, 6, 0.5, -0.52)
    return V2, F2
def side_of(n): return 'L' if n[-1] == 'l' or n.startswith('Left') else 'R' if n[-1] == 'r' or n.startswith('Right') else 'M'
ORD = dict(First='1st', Second='2nd', Third='3rd', Fourth='4th', Fifth='5th', Sixth='6th', Seventh='7th', Eighth='8th', Ninth='9th', Tenth='10th', Eleventh='11th', Twelfth='12th')
def title(n):
    """The atlas's own name of a mesh, as a label: First_ribl -> Left 1st rib."""
    t = re.sub(r'\(.*?\)', '', n).replace('_', ' '); sd = 'Left ' if t[-1:] == 'l' and re.search(r'(rib|nucleus|Putamen|pallidus|body|plexus|ventricle|Fornix|Thalamus|Hippocampus)l$', t) else 'Right ' if t[-1:] == 'r' and re.search(r'(rib|nucleus|Putamen|pallidus|body|plexus|ventricle|Fornix|Thalamus|Hippocampus)r$', t) else ''
    if sd: t = t[:-1]
    for a, b in ORD.items(): t = re.sub(r'^%s rib' % a, b + ' rib', t)
    t = t.strip(); return sd + (t[0].lower() + t[1:] if sd else t)
def each(o, k, rx, key, tris, side=None, organ=None, **kw):
    """Every mesh of the source that matches becomes a part of its own under one key."""
    for x in src(k)[0]:
        if x['n'] > 60 and re.fullmatch(rx, x['name']): V, F = mesh(k, re.escape(x['name'])); sd = side or side_of(x['name']); o.add(f"{key}|{sd}|{number(organ or o.name, key, sd, V)}|{title(x['name'])}", V, F, tris, **kw)
def split(V, F, seeds):
    """One surface shared out: every triangle goes to the seed it is nearest to, so neighbours meet without a gap."""
    ce = V[F].mean(1); return np.argmin([cKDTree(q).query(ce)[0] for q in seeds], 0)
def sub(V, F, f): u, i = np.unique(F[f], return_inverse=True); return V[u], i.reshape(-1, 3)
def regions(V, F, seeds, soft=0.22, turns=90):
    """Shares the cortex out over the gyri of the atlas with borders that run in the sulci: neighbours agree, except across the bottom of a fold; islands go."""
    ce = V[F].mean(1); D = np.array([cKDTree(q).query(ce)[0] for q in seeds]).T; U = np.exp(-(D - D.min(1)[:, None]) / soft); m = trimesh.Trimesh(V, F, process=False); a, b = m.face_adjacency.T; fold = np.where(m.face_adjacency_convex, 0.0, m.face_adjacency_angles); w = np.exp(-(fold / 0.35) ** 2) + 0.02  # a fold's bottom hardly joins its two sides
    G = csr_matrix((np.r_[w, w], (np.r_[a, b], np.r_[b, a])), shape=(len(F), len(F))); deg = np.asarray(G.sum(1)) + 1e-9; P = U / U.sum(1)[:, None]
    for _ in range(turns): P = U * np.exp(4.0 * np.asarray(G @ P) / deg); P /= P.sum(1)[:, None]
    who = P.argmax(1); side = ce[:, 0] > 0; ar = m.area_faces
    for _ in range(6):                                                                                      # an island takes the colour around it
        ok = who[a] == who[b]; n, lab = connected_components(csr_matrix((np.ones(ok.sum()), (a[ok], b[ok])), shape=(len(F), len(F))), directed=False); size = np.bincount(lab, ar, n); most = np.zeros(len(seeds)); np.maximum.at(most, who, size[lab]); small = size[lab] < 0.12 * most[who]
        if not small.any(): break
        vote = np.zeros((n, len(seeds))); e = ~ok; np.add.at(vote, (lab[a[e]], who[b[e]]), 1); np.add.at(vote, (lab[b[e]], who[a[e]]), 1); new = vote.argmax(1); who = np.where(small & (vote[lab].sum(1) > 0), new[lab], who)
    print('   islands left:', int(small.sum())); return who
def tendon_faces(x):
    """Middle of each face of a muscle of the atlas, and whether the atlas paints it as tendon."""
    A = src('mus')[1]; at = x['off']; P, B = [], []
    for g in x['g']: n = g[1]; P.append(A[at + g[0]:at + g[0] + n].reshape(-1, 3, 3).mean(1)); B.append(np.full(n // 3, g[2] == 'Tendon'))
    return np.vstack(P).astype(float), np.concatenate(B)
def tidy(a, F):
    """Fat lies in the grooves: a patch of its own, away from them, goes."""
    on = a > 0.12
    if on.sum() < 30: return a
    f = F[on[F].all(1)]; n, lab = connected_components(csr_matrix((np.ones(3 * len(f)), (f.ravel(), np.roll(f, 1, 1).ravel())), shape=(len(a), len(a))), directed=False); c = np.bincount(lab[on], minlength=n); return np.where(on & (c[lab] < 0.12 * on.sum()), 0.0, a)
def diaphragm(o):
    """The atlas marks which faces are tendon; the fibres run from that tendon outward and down."""
    V, F = mesh('mus', 'Diaphragm'); o.add('diaphragm|M|FMA13295', V, F, 14000, relax=2); q = o.P[-1]; x = [x for x in src('mus')[0] if x['name'] == 'Diaphragm'][0]; T, B = tendon_faces(x)
    d, k = cKDTree(T).query(q['V'], k=5); w = smooth(B[k].mean(1)[:, None].astype(float), q['F'], 6, 0.5)[:, 0]; c = T[B].mean(0); r = q['V'] - c; a = np.arctan2(r[:, 0], r[:, 2]); q['fib'] = np.c_[(a + np.pi) * 9.0, np.zeros(len(a)), np.linalg.norm(r, axis=1)]; q['mid'] = np.zeros(len(a)); q['tendon'] = np.clip((w - 0.25) / 0.5, 0, 1); print('   diaphragm tendon', round(float(q['tendon'].mean()), 2), 'around', np.round(c, 1))
def big_vessel(o, name, rx, tris, wall=0.12, cl=None, h=0.07): vessel(o, [(name, rx, cl)], wall, tris, h=h)


def thorax(o):
    each(o, 'bon', r'(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth)_rib[lr]', 'ribs', 900, relax=1); each(o, 'bon', r'Manubrium_of_sternum|Body_of_sternum|Xiphoid_process', 'sternum', 1400, side='M', relax=1)
    for sd in 'LR': o.add(f'costalCartilage|{sd}|', *mesh('bon', f'Costal_cartilage_of_.*_rib{sd.lower()}'), 6000, relax=1)
def lungs():
    o = Organ('lungs'); v = lambda rx: mesh('vis', rx)
    for n, rx in (('rul|R|FMA7333', 'Superior_lobe_of_right_lung'), ('rml|R|FMA7383', 'Middle_lobe_of_right_lung'), ('rll|R|FMA7337', 'Inferior_lobe_of_right_lung'), ('lul|L|FMA7370', 'Superior_lobe_of_left_lung'), ('lll|L|FMA7371', 'Inferior_lobe_of_left_lung')): o.add(n, *v(rx), 8000, relax=3)
    o.add('trachea|M|FMA7394', *v('Trachea'), 4500, relax=1); o.add('bronchi|R|FMA7409-R|Right bronchial tree', *v(r'(Right_main_bronchus|Intermediate_bronchusr|Right_.*lobar_bronchus|Middle_lobar_bronchusr|.*_bronchus_of_right_lung_.*)'), 13000, relax=1); o.add('bronchi|L|FMA7409-L|Left bronchial tree', *v(r'(Left_main_bronchus|Left_.*lobar_bronchus|.*_bronchus_of_left_lung.*)'), 11000, relax=1)
    o.add('larynx|M|FMA55099', *mesh('bon', 'Thyroid_cartilage|Cricoid_cartilage|Arytenoid_cartilage[lr]'), 5000, relax=2); diaphragm(o); o.add('heart|M|FMA7274', *mesh('ves', '(Right|Left)_(ventricle|atrium)'), 9000, relax=2)
    big_vessel(o, 'pulmonaryArteries|M|FMA66326', 'Pulmonary_trunk|Bifurcation_of_pulmonary_trunk|(Right|Left)_pulmonary_artery', 4000); big_vessel(o, 'pulmonaryVeins|M|FMA66643', '(Left|Right)_(superior|inferior)_pulmonary_vein', 3000)
    vessel(o, [('aorta|M|FMA3734|Aorta', 'Ascending_aorta', None), ('aorta|M|FMA3734|Aorta', 'Aortic_arch', None), ('aorta|M|FMA3734|Aorta', 'Thoracic_aorta', (1, 118.0, True)), ('aorta|M|FMA3932|Brachiocephalic trunk', 'Brachiocephalic_trunk', None), ('aorta|M|FMA4058|Left common carotid artery', 'Left_common_carotid_artery', (1, 141.6, False)), ('aorta|M|FMA4694|Left subclavian artery', 'Left_subclavian_artery', (1, 142.1, False))], 0.13, 1300); big_vessel(o, 'svc|M|FMA4720', 'Superior_vena_cava', 1600)
    groove = cKDTree(np.vstack([mesh('ves', x)[0] for x in ('Right_coronary_artery', 'Anterior_interventricular_artery', 'Circumflex_artery_of_heart')])); thorax(o)
    o.bake(far=3.0, shell='ribs|sternum|costal', alone='diaphragm', inner='heart|bronchi|trachea|larynx|pulmonary|aorta|svc', fat=lambda n, V, N: 0.8 * np.exp(-(groove.query(V)[0] / 0.32) ** 2) if n.startswith('heart') else np.zeros(len(V)))
    for q in o.P:
        if 'tendon' in q: q['C'][:, 1] = q['tendon']; q['C'][:, 0] = 0.35 + 0.65 * q['C'][:, 0]; q['C'][:, 3] = 0.5
    o.write()

def liver_parts(o, tris):
    V, F = mesh('vis', 'Liver'); F = outward(V, F); V, F = finer(V, F, 24000); V = smooth(V, F, 4, 0.5, -0.52); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - 2 * tris / len(F)), agg=3); V = V.astype(float); seg = lambda n: mesh('vis', f'.*_segment_of_liver_\\({n}\\)')[0]; right, left = (np.vstack([seg(k) for k in q]) for q in (('V', 'VI', 'VII', 'VIII'), ('II', 'III', 'IV')))
    # right and left liver meet in a plane from the bed of the gallbladder to the vena cava (Cantlie's line), here laid through the atlas's segments; each half is solid
    V, F = whole(V, F, 12); d, j = cKDTree(left).query(right); near = (right[d < 0.25] + left[j[d < 0.25]]) / 2; c = near.mean(0); n = np.linalg.svd(near - c, full_matrices=False)[2][2]; n = n if n[0] < 0 else -n; print('   plane of the liver', np.round(c, 1), np.round(n, 2), 'off it (cm)', round(float(np.abs((near - c) @ n).mean()), 2))
    tail = seg('I'); far_ = np.minimum(cKDTree(right).query(V)[0], cKDTree(left).query(V)[0]) - cKDTree(tail).query(V)[0]; V, F, cau, _ = isosplit(V, F, smooth(far_[:, None], F, 20, 0.5)[:, 0]); NF = np.array(trimesh.Trimesh(V, F, process=False).vertex_normals); full = cKDTree(V)
    under = np.setdiff1d(F[cau], F[~cau]); W_ = V.copy(); W_[under] -= NF[under] * 0.06                        # the caudate lies on the halves as a lid
    for nm, s_ in (('rightLobe|M|FMA7197-rightLobe', 1), ('leftLobe|M|FMA7197-leftLobe', -1)):
        m = trimesh.intersections.slice_mesh_plane(trimesh.Trimesh(W_, F, process=False), n * s_, c, cap=True, engine='manifold'); v_, f_ = weld(np.asarray(m.vertices), np.asarray(m.faces), 4); flat = (np.abs((v_[f_] - c) @ n) < 1e-3).all(1); u = np.unique(f_[flat]); v2 = np.vstack([v_, v_[u]]); mp = np.arange(len(v_)); mp[u] = np.arange(len(v_), len(v2)); f_[flat] = mp[f_[flat]]          # its own corners: a sharp edge
        q = o.add(nm, v2, f_, 10 ** 6, relax=0, turn=False); q['Nf'] = np.arange(len(v_)), NF[full.query(v_)[1]]
    q = o.add('caudateLobe|M|', *sub(V, F, cau), 10 ** 6, relax=0, turn=False); q['Nf'] = np.arange(len(q['V'])), NF[np.unique(F[cau])]
def duodenum(o, name, tris):
    """The atlas's duodenum opens to the front, where its own stomach stood. Ours reaches it from the left: a cap from the pylorus back and up to the neck of the gallbladder, then down; a hollow cut end at the jejunum."""
    V, F = whole(*mesh('vis', 'Duodenum'), 12); V, F = finer(V, outward(V, F), 9000); V, F = plane(V, F, [-4.3, 111.7, 2.0], [-0.15, -1.0, -0.25]); V, F = whole(V, F, 12)                                     # below the superior flexure it is the atlas's
    V, F = moulded([[(-2.18, 113.27, 4.95, 0.74), (-2.55, 113.33, 4.78, 0.96), (-3.1, 113.55, 4.45, 1.16), (-3.8, 113.7, 3.8, 1.24), (-4.45, 113.35, 2.95, 1.24), (-4.85, 112.3, 2.2, 1.28), (-5.1, 111.0, 1.75, 1.30)]], (V, outward(V, F)), tris=tris, blend=0.5); return o.add(name, V, F, 10 ** 6, relax=0)
def bile_duct(o):
    """Common hepatic duct, cystic duct, bile duct: right of the portal vein, behind the duodenal cap and the head of the pancreas, to the papilla on the inner wall of the descending duodenum. (The atlas's runs in front of the head and ends on the outer wall.)"""
    o.add('bileDuct|M|', *moulded([[(-2.25, 117.7, 4.6, 0.24), (-2.05, 116.6, 4.15, 0.25), (-1.8, 115.3, 3.65, 0.30), (-1.9, 114.2, 2.95, 0.31), (-2.35, 113.0, 1.7, 0.30), (-2.7, 112.0, 1.15, 0.29), (-3.15, 111.0, 1.15, 0.28), (-3.7, 110.0, 1.5, 0.27), (-4.35, 109.35, 2.1, 0.22)], [(-3.0, 115.74, 3.92, 0.22), (-2.6, 116.0, 4.05, 0.17), (-2.2, 115.75, 3.95, 0.16), (-1.88, 115.4, 3.7, 0.18)]], h=0.055, blend=0.2, tris=3600), 10 ** 6, relax=0)
def liver():
    o = Organ('liver'); liver_parts(o, 12000); o.add('gallbladder|M|FMA7202', *mesh('vis', 'Gallbladder'), 2600, fine=2800, relax=3); bile_duct(o); o.add('pancreas|M|FMA7198nsn', *mesh('vis', 'Pancreas'), 5000, relax=1); duodenum(o, 'duodenum|M|FMA7206', 6500); stomach(o, 11000)
    big_vessel(o, 'ivc|M|FMA10951', r'Inferior_vena_cava_\(.*', 2600, cl=(1, 98.5, True)); big_vessel(o, 'gutVeins|M|FMA14331', 'Hepatic_portal_vein|Splenic_vein|Superior_mesenteric_vein', 5000, wall=0.08, cl=(1, 105.8, True)); a_, b_ = mesh('ves', 'Coeliac_trunk|Common_hepatic_artery|Proper_hepatic_artery|Left_gastric_artery'); o.add('hepaticArtery|M|FMA14771', *sub(a_, b_, a_[b_].mean(1)[:, 0] > -8.5), 2800, relax=2); o.add('spleen|M|FMA7196', *mesh('lym', 'Spleen'), 2600, fine=5000, relax=3)
    o.bake(near='gutVeins', far=3.0, reach=0.3); o.write()
def gut():
    o = Organ('gut'); v = lambda rx: mesh('vis', rx); o.add('liver|M|FMA7197', *v('Liver'), 10000, fine=24000, relax=4, turn=True); o.add('gallbladder|M|FMA7202', *v('Gallbladder'), 1800, fine=2800, relax=3); stomach(o, 11000); window(o); o.add('esophagus|M|FMA7131', *v('Oesophagus'), 4000, relax=3); duodenum(o, 'duodenum|M|FMA7206', 5500)
    o.add('spleen|M|FMA7196', *mesh('lym', 'Spleen'), 3000, fine=5000, relax=3); o.add('pancreas|M|FMA7198nsn', *v('Pancreas'), 4000, relax=1); o.add('colon|M|FMA14543nsn', *v('Ascending_colon|Transverse_colon|Descending_colon|Sigmoid_colon'), 26000, relax=2); o.add('taeniae|M|', *v('Omental_taenia|Free_taenia|Mesocolic_taenia'), 5000, relax=1); o.add('appendix|M|FMA14542', *v('Vermiform_appendix'), 900, fine=1000, relax=2)
    for k, f in (('jejunum', 'FMA7207'), ('ileum', 'FMA7208'), ('rectum', 'FMA14544')): o.add(f'{k}|M|{f}', *shape('gut', k), 17000 if k != 'rectum' else 3000, relax=5)
    o.add('veins|M|FMA14331', *mesh('ves', 'Hepatic_portal_vein|Splenic_vein|Superior_mesenteric_vein|Inferior_mesenteric_vein|Middle_colic_vein|Right_colic_vein'), 5500, relax=2); o.add('arteries|M|', *mesh('ves', 'Superior_mesenteric_artery|Inferior_mesenteric_artery|Ileocolic_artery|.*_branch_of_ileocolic_artery|(Right|Middle|Left)_colic_artery|.*_branch_of_left_colic_artery|Coeliac_trunk|Splenic_artery|Left_gastric_artery'), 6500, relax=2)
    o.bake(near='veins|arteries', far=3.0, reach=0.35); o.write()
def block():
    o = Organ('organ'); v = lambda rx: mesh('vis', rx); o.add('liver', *v('Liver'), 12000, fine=24000, relax=4); o.add('gallbladder', *v('Gallbladder'), 2000, fine=2800, relax=3); stomach(o, 11000); duodenum(o, 'duodenum', 6000); o.add('pancreas', *v('Pancreas'), 5200, relax=1); o.add('spleen', *mesh('lym', 'Spleen'), 4000, fine=5000, relax=3); o.add('kidneys', *v('Kidney[lr]'), 9000, fine=20000, relax=4); o.add('adrenals', *v('Suprarenal_gland[lr]'), 3000, relax=1); o.add('ureters', *v('Ureter[lr]|Renal_pelvis[lr]'), 3000, relax=1)
    big_vessel(o, 'aorta', 'Abdominal_aorta', 3000, wall=0.12); big_vessel(o, 'ivc', r'Inferior_vena_cava_\(.*', 2600, cl=(1, 92.0, True)); big_vessel(o, 'portal', 'Hepatic_portal_vein|Splenic_vein|Superior_mesenteric_vein|Inferior_mesenteric_vein', 5000, wall=0.07, cl=(1, 105.8, True)); o.add('renalVessels', *mesh('ves', '(Right|Left)_renal_(artery|vein)'), 2600, fine=2600, relax=2)
    c = np.array([0, 0, 0.0]); al = np.vstack([q['V'] for q in o.P]); lo, hi = al.min(0), al.max(0); c = (lo + hi) / 2
    o.bake(near='portal', far=3.0, reach=0.3)
    for q in o.P: q['V'] = q['V'] - c + np.array([0.5, 7.0, -1.4])
    o.write()
def brain():
    o = Organ('brain'); n = lambda rx: mesh('ner', rx); C = np.array([0, 161.2, -0.8]); g = {}
    for x in trimesh.load(f'{W}/raw.glb', process=False).geometry.items(): g[x[0]] = weld(np.asarray(x[1].vertices) / 10 + C, np.asarray(x[1].faces))
    LOBE = {'frontal': r'.*(frontal_gyrus|Orbital_gyri|Gyrus_rectus|Straight_gyrus|Frontomarginal|Transverse_frontopolar|Subcallosal|frontal_sulcus|Suborbital|Orbital_sulc|Olfactory_sulcus|Precentral_sulcus|Paracentral_sulcus).*l', 'motor': r'Precentral_gyrus.*l', 'sensory': r'Postcentral_gyrus.*l', 'parietal': r'.*(Subcentral_gyrus|Sulcus_interm|parietal|Supramarginal|Angular_gyrus|Precuneus|Postcentral_sulcus|Intraparietal|Subparietal|Sulcus_intermedius).*l', 'temporal': r'.*(emporal|Collateral_sulcus).*l', 'occipital': r'.*(ccipital|Cuneus|Calcarine|Lingual|Lunate|transverse_collateral).*l', 'cingulate': r'.*(ingul).*l', 'insula': r'Circular_sulcus_of_insula.*l'}
    L = [x['name'] for x in src('ner')[0] if x['n'] > 60]; pts = {}
    for k, rx in LOBE.items():
        m = [q for q in L if re.fullmatch(rx, q) and not re.search('nerve|artery|lobe|pole_|Superior_temporal_sulcus|Parieto-occipital', q)]; pts[k] = np.vstack([mesh('ner', re.escape(q))[0] for q in m]); print('  ', k, len(m))
    # What the atlas calls Paracentral_sulcus lies in the middle frontal gyrus, its Insula_(Subcentral_gyrus...) on the outer surface: both go where they lie.
    para = mesh('ner', r'Paracentral_gyrus_and_sulcus.*l')[0]; cs = mesh('ner', 'Central_sulcusl')[0]; back = cs[cs[:, 0] < cs[:, 0].min() + 0.5][:, 2].mean(); print('   central sulcus reaches the midline at z', round(float(back), 2)); pts['motor'] = np.vstack([pts['motor'], para[para[:, 2] > back]]); pts['sensory'] = np.vstack([pts['sensory'], para[para[:, 2] <= back]]); keys = list(LOBE); V, F = g['cortex']; F = outward(V, F); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=1 - 44000 / len(F), agg=7); V = V.astype(float); print('  cortex', len(F));
    who = regions(V, F, [pts[k] for k in keys])
    for i, k in enumerate(keys):
        W_, X = sub(V, F, who == i)
        for sd, m in (('L', 1), ('R', -1)): U = W_ * [m, 1, 1]; o.add(f"{k}|{sd}|{number('brain', k, sd, U)}", U, X if m > 0 else X[:, ::-1], 99999, relax=0, turn=False)
    V, F = g['cerebellum']; o.add('cerebellum|M|FMA67944', V, F, 14000, relax=1); V, F = g['stem']; ce = V[F].mean(1)[:, 1]
    for k, f, a, b in (('midbrain', 'FMA62394', 160.55, 175), ('pons', 'FMA67943', 157.75, 160.55), ('medulla', 'FMA62004', 154.6, 157.75), ('cord', 'FMA78497', 0, 154.6)): o.add(f'{k}|M|{f}', *sub(V, F, (ce >= a) & (ce < b)), 7000, relax=0, turn=False)
    for k, rx in (('basal', '(Putamen|Caudate_nucleus|Globus_pallidus)[lr]'), ('thalamus', 'Thalamus[lr]'), ('hippocampus', 'Hippocampus[lr]'), ('amygdala', 'Amygdaloid_body[lr]'), ('choroid', 'Choroid_plexus[lr]'), ('fornix', 'Fornix[lr]')): each(o, 'ner', rx, k, 2200, fine=1500, relax=3)
    each(o, 'ner', '(Lateral_ventricle[lr]|Third_ventricle|Fourth_ventricle|Aqueduct_of_midbrain)', 'ventricles', 2600, relax=2); o.add('callosum|M|FMA86464', *n('Corpus_callosum'), 4000, relax=3); o.add('hypothalamus|M|FMA62008nsn', *n('Hypothalamus'), 2200, relax=2); o.add('vision|M|FMA62045', *n('Optic_(chiasm|tract)[lr]|Optic_nerve_.*[lr]'), 5000, relax=1); o.add('pituitary|M|FMA13889', *mesh('vis', 'Adenohypophysis|Neurohypophysis'), 1300, relax=1); o.add('pineal|M|FMA62033', *mesh('vis', 'Pineal_gland'), 600, relax=1)
    o.add('skull|M|FMA46565', *mesh('bon', r'(Frontal_bone|Parietal_bone[lr]|Temporal_bone[lr]|Occipital_bone|Sphenoid(al)?_bone|Ethmoid(al)?_bone|Zygomatic_bone[lr]|Maxilla[lr]|Nasal_bone[lr]|Mandible|Lacrimal_bone[lr]|Palatine_bone[lr]|Vomer)'), 34000, relax=1); o.add('teeth|M|', *mesh('bon', r'(Upper|Lower)_\w*(incisor|canine|premolar|molar)\w*'), 7000, relax=0)
    for sd, x in (('L', 3.06), ('R', -3.06)):
        b = trimesh.creation.icosphere(4, 1.2); o.add(f'eyes|{sd}|FMA12513-{sd}', np.asarray(b.vertices) + [x, 159.14, 6.3], np.asarray(b.faces), 5200, relax=0)
    o.bake(far=1.1, rays=48, shell='skull|teeth', inner='basal|thalamus|hippo|amygd|choroid|fornix|ventric|callosum|hypothal|vision|pituit|pineal|midbrain|eyes'); o.write()
# --- the whole body: bones, vessels, muscles, organs -------------------------------------------------------------------------------------------------
def fit(q_, tris, floor=60):
    """Shares a number of triangles over the parts by their size, and thins each to its share. q_: [(V, F, extra per corner)]."""
    A = np.array([trimesh.Trimesh(V, F, process=False).area for V, F, _ in q_]); w = A ** 0.85; w = w / w.sum(); out = []
    for (V, F, x), k in zip(q_, np.maximum(floor, w * tris)):
        if len(F) > k * 1.05:
            V2, F2 = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=1 - k / len(F), agg=4); d, j = cKDTree(V).query(V2, k=3); g = 1 / (d + 1e-4); g /= g.sum(1)[:, None]
            if x is not None: near = np.abs(x[j] - x[j[:, :1]]).max((1, 2)) < 2.5; x = np.where(near[:, None], (x[j] * g[..., None]).sum(1), x[j[:, 0]])
            V, F = V2.astype(float), F2
        out.append((V, F, x))
    return out
def pile(q_):
    o, P, T, X = 0, [], [], []
    for V, F, x in q_: P.append(V); T.append(F + o); o += len(V); X.append(x)
    return np.vstack(P), np.vstack(T), (np.vstack(X) if X[0] is not None else None)
def every(k, want): return [(x['name'], *mesh(k, re.escape(x['name']))) for x in src(k)[0] if x['n'] > 60 and want(x['name'])]
BONE = re.compile(r'(?!.*(cells_of|Sinus_|cartilage|muscle|_part_|head_of|ligament)).*(bone|bones_of_foot|phalanx_of_.*|rib|sternum|Xiphoid_process|Sacrum|Coccyx|Femur|Fibula|Humerus|Radius|Ulna|Tibia|Talus|Calcaneus|Patella|Scapula|Clavicle|Mandible|Maxilla|Vomer|concha_bone)[lr]?'); TOOTH = re.compile(r'(Upper|Lower)_.*(incisor|canine|premolar|molar_tooth|molar).*'); VERT = re.compile(r'(Atlas_\(C1\)|Axis_\(C2\)|Vertebra_.*|.*_vertebra.*)')
def oldwhole(pack):
    """The whole body pack being replaced, part by part: (corners, triangles, muscle number of each corner)."""
    import gzip, os
    m = json.load(open(f'{OLDDIR}/manifest.json')); e = next(o for o in m['wholeBody'] if o['id'] == pack); b = gzip.open(f"{OLDDIR}/{os.path.basename(e['url'])}").read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]; g = {}
    def acc(i): q = J['accessors'][i]; v = J['bufferViews'][q['bufferView']]; dt = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[q['componentType']]; c = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[q['type']]; z = c * np.dtype(dt).itemsize; st = v.get('byteStride') or z; raw = np.frombuffer(B, 'u1', (q['count'] - 1) * st + z, v.get('byteOffset', 0) + q.get('byteOffset', 0)); return np.frombuffer(np.r_[raw, np.zeros(st - z, 'u1')].reshape(-1, st)[:, :z].tobytes(), dt).reshape(-1, c)
    for nd in J['nodes']:
        if 'mesh' not in nd: continue
        p = J['meshes'][nd['mesh']]['primitives'][0]; V = acc(p['attributes']['POSITION']) * nd.get('scale', [1] * 3) + nd.get('translation', [0] * 3); F = acc(p['indices']).reshape(-1, 3).astype(int); g[nd['name'].split('|')[0]] = (*(weld(V, F) if '_MID' not in p['attributes'] else (V, F)), np.round(acc(p['attributes']['_MID'])[:, 0]).astype(int) if '_MID' in p['attributes'] else None)
    return g
FIT = []
def onto():
    """One scale, one turn and one shift that bring the old body onto this skeleton (both come from BodyParts3D)."""
    if FIT: return FIT[0]
    P = oldwhole('body')['skeleton'][0]; Q = np.vstack([V for _, V, _ in every('bon', lambda n: (BONE.fullmatch(n) or n.startswith('Costal_cart')) and not TOOTH.fullmatch(n) and not VERT.fullmatch(n))]); T = cKDTree(Q); P = P[np.random.default_rng(1).choice(len(P), 9000, False)]; k_ = np.ptp(Q[:, 1]) / np.ptp(P[:, 1]); X = P * k_; X += (Q.min(0) + Q.max(0)) / 2 - (X.min(0) + X.max(0)) / 2
    for _ in range(60): d, j = T.query(X); ok = d < np.quantile(d, 0.8); M, _, _ = trimesh.registration.procrustes(P[ok], Q[j[ok]], reflection=False); X = P @ M[:3, :3].T + M[:3, 3]
    print('  old body fitted, bones apart (cm)', round(float(np.median(T.query(X)[0])), 3), 'scale', round(float(np.cbrt(np.linalg.det(M[:3, :3]))), 4)); FIT.append(M); return M
def body():
    o = Organ('body'); v = lambda rx: mesh('vis', rx); b = every('bon', lambda n: BONE.fullmatch(n) and not TOOTH.fullmatch(n) and not VERT.fullmatch(n)); print('  bones', len(b)); V, F, _ = pile(fit([(V, outward(V, F), None) for _, V, F in b], 120000, 100)); o.add('skeleton|M|', V, F, 10 ** 7, relax=0, turn=False)
    c = every('bon', lambda n: n.startswith('Costal_cartilage')); V2, F2, _ = pile(fit([(V, outward(V, F), None) for _, V, F in c], 12000)); o.add('costalCartilage|M|', V2, F2, 10 ** 7, relax=0, turn=False)
    V, F = oldwhole('body')['skin'][:2]; M = onto(); o.add('skin|M|FMA7163', V @ M[:3, :3].T + M[:3, 3], F, 34000, relax=1)
    x = trimesh.load(f'{W}/raw.glb', process=False).geometry; C = np.array([0, 161.2, -0.8]); h = {k: weld(np.asarray(x[k].vertices) / 10 + C, np.asarray(x[k].faces)) for k in ('cortex', 'cerebellum', 'stem')}; a = h['cortex']; a = (np.vstack([a[0], a[0] * [-1, 1, 1]]), np.vstack([a[1], a[1][:, ::-1] + len(a[0])])); V, F, _ = pile(fit([(*a, None), (*h['cerebellum'], None)], 44000)); o.add('brain|M|FMA50801', V, F, 10 ** 7, relax=0); o.add('brainstem|M|', *h['stem'], 5000, relax=1)
    o.add('heart|M|FMA7088', *mesh('ves', '(Right|Left)_(ventricle|atrium)'), 16000, relax=3); V, F, _ = pile(fit([(V, F, None) for _, V, F in every('ves', lambda n: re.fullmatch('Right_coronary_artery|Left_coronary_artery|Anterior_interventricular_artery|Circumflex_artery_of_heart|Right_inferolateral_branch.*', n))], 9000)); o.add('coronaryArteries|M|', V, F, 10 ** 7, relax=0)
    o.add('lungs|M|FMA7195', *v('.*_lobe_of_(right|left)_lung'), 22000, relax=3); o.add('trachea|M|FMA7394', *v('Trachea|(Right|Left)_main_bronchus'), 4500, relax=1); o.add('liver|M|FMA7197', *v('Liver'), 9000, fine=24000, relax=4); o.add('gallbladder|M|FMA7202', *v('Gallbladder'), 1600, fine=2800, relax=3); o.add('stomach|M|FMA7148', *stomach(None, 7000), 10 ** 6, relax=0, turn=False); o.add('esophagus|M|FMA7131', *v('Oesophagus'), 2500, relax=3); o.add('pancreas|M|FMA7198', *v('Pancreas'), 3600, relax=1); duodenum(o, 'duodenum|M|FMA7206', 3200)
    A, B_ = shape('gut', 'jejunum'), shape('gut', 'ileum'); o.add('smallint|M|FMA7200', np.vstack([A[0], B_[0]]), np.vstack([A[1], B_[1] + len(A[0])]), 26000, relax=5); A, B_ = v('Ascending_colon|Transverse_colon|Descending_colon|Sigmoid_colon'), shape('gut', 'rectum'); o.add('colon|M|FMA7201', np.vstack([A[0], B_[0]]), np.vstack([A[1], B_[1] + len(A[0])]), 20000, relax=2); o.add('spleen|M|FMA7196', *mesh('lym', 'Spleen'), 2600, fine=5000, relax=3); o.add('kidneys|M|FMA7203', *v('Kidney[lr]'), 7000, fine=20000, relax=4); o.add('bladder|M|FMA15900', *v('Urinary_bladder'), 2600, fine=5000, relax=3)
    vessel(o, [('aorta|M|FMA3734', 'Ascending_aorta|Aortic_arch|Thoracic_aorta|Abdominal_aorta', None), ('aorta|M|', 'Brachiocephalic_trunk', (1, 'low', 2.0)), ('aorta|M|', 'Left_common_carotid_artery', (1, 'low', 1.8)), ('aorta|M|', 'Left_subclavian_artery', (1, 'low', 1.6))], 0.14, 2400, h=0.09, root=lambda c: c[1] > 128); a = o.P[-4:]; big_vessel(o, 'ivc|M|FMA10951', r'Inferior_vena_cava_\(.*', 3000, h=0.09); big_vessel(o, 'portal|M|FMA50735', 'Hepatic_portal_vein|Splenic_vein|Superior_mesenteric_vein|Inferior_mesenteric_vein', 5000, wall=0.07, h=0.08)
    o.bake(near='coronary', far=2.6, reach=0.42, rays=44, shell='skeleton|costal', inner='brain', skin='skin|M|FMA7163'); o.write()
def body_extra():
    o = Organ('body_extra'); b = every('bon', lambda n: VERT.fullmatch(n)); print('  vertebrae', len(b)); V, F, _ = pile(fit([(V, outward(V, F), None) for _, V, F in b], 46000, 700)); o.add('vertebrae|M|', V, F, 10 ** 7, relax=0, turn=False); V, F, _ = pile(fit([(V, outward(V, F), None) for _, V, F in every('joi', lambda n: n.startswith('Intervertebral_disc'))], 9000, 120)); o.add('discs|M|', V, F, 10 ** 7, relax=0, turn=False)
    V, F, _ = pile(fit([(V, outward(V, F), None) for _, V, F in every('bon', lambda n: TOOTH.fullmatch(n))], 12000, 150)); o.add('teeth|M|', V, F, 10 ** 7, relax=0, turn=False); o.add('ureters|M|', *mesh('vis', 'Ureter[lr]|Renal_pelvis[lr]'), 2600, relax=1); o.add('adrenals|M|', *mesh('vis', 'Suprarenal_gland[lr]'), 2400, relax=1); o.add('nasalcart|M|', *mesh('bon', '.*(nasal|alar).*cartilage.*'), 2400, relax=1); o.add('larynx|M|FMA55099', *mesh('bon', 'Thyroid_cartilage|Cricoid_cartilage|Hyoid_bone|Arytenoid_cartilage[lr]'), 5000, relax=2); o.bake(far=2.6, rays=48); o.write()
def vessels():
    o = Organ('vessels'); no = re.compile(r'(?i)coronary|cardiac|aort|vena_cava|pulmon|ventric|atri|leaflet|papill|valve|intrarenal|portal|splenic_vein|mesenteric_vein|septal|heart|interventr|circumflex_artery_of_heart|cusp|chord|sinus_of'); ve = re.compile(r'(?i)vein|venous|sinus|vena')
    for key, pick in (('artbranch', lambda n: not ve.search(n)), ('veinbranch', lambda n: ve.search(n))):
        q = [(V, F) for n, V, F in every('ves', lambda n: not no.search(n) and pick(n))]; A = np.array([trimesh.Trimesh(V, F, process=False).area for V, F in q]); keep = np.argsort(-A)[:int(len(A) * 0.86)]; print('  ', key, len(keep), 'of', len(q)); V, F, _ = pile(fit([(q[i][0], outward(*q[i]), None) for i in keep], 40000, 60)); o.add(f'{key}|M|', V, F, 10 ** 7, relax=0, turn=False)
    vessel(o, [('pulmart|M|FMA66326', 'Pulmonary_trunk|Bifurcation_of_pulmonary_trunk|(Right|Left)_pulmonary_artery', None)], 0.12, 6000, h=0.08, root=lambda c: c[1] < 133.5 and c[2] > 3); vessel(o, [('pulmvein|M|FMA66643', '(Left|Right)_(superior|inferior)_pulmonary_vein', None)], 0.08, 4500, h=0.05); o.bake(far=1.6, rays=40); o.write()
SAME = {'corrugator supercilii': 'corrugator supercilii', 'levator nasolabialis': 'levator labii superioris alaeque nasi', 'bucinator': 'buccinator', 'epicranial aponeurosis': 'aponeurosis of epicranius', 'quadratus plantae': 'flexor accessorius', 'iliocostalis colli': 'iliocostalis cervicis', 'longissimus colli': 'longissimus cervicis', 'spinalis colli': 'spinalis cervicis', 'semispinalis colli': 'semispinalis cervicis', 'splenius colli': 'splenius cervicis', 'interspinales colli': 'interspinales cervicis', 'levatores longi costarum': 'levatores costarum longi', 'levatores breves costarum': 'levatores costarum breves', 'flexor digiti minimi of foot': 'flexor digiti minimi brevis of foot', 'flexor digiti minimi of hand': 'flexor digiti minimi brevis of hand', 'lumbrical of hand': 'lumbricals of hand', 'pubo-analis': 'puborectalis', 'lateral intertransversarii lumborum': 'lateral lumbar intertransversarius', 'medial intertransversarii lumborum': 'medial lumbar intertransversarius', 'plantar interossei': 'second plantar interosseous of foot', 'palmar interossei': 'palmar interossei of hand', 'lumbrical of foot': 'second lumbrical of foot', 'rotatores': 'thoracic rotator', 'depressor septi': 'depressor septi nasi'}
MSKIP = re.compile(r'(?i)bursa|sheath|septum|tendinous_ring|retinaculum_of_ank|Trochlea|glossus|palat|pharyn|laryn|aryt|thyroid_muscle_part|part_of_(thyro|crico)|crico|(superior|inferior|medial|lateral)_rectus_muscle|(superior|inferior)_oblique_muscle|Levator_palp|vocal|stapedius|tensor_tymp|tarsus|patellar_ret|Diaphragm|arch$|fascia(?!e_latae)|transverse_meta|ligament(?!l|r)|investing|auric|sacrococ|bulbo|ischio|perine')
def words(t): t = re.sub(r'\(.*?\)', '', t.replace('_', ' ')).lower(); t = re.sub(r'\b(muscles?|the|parts?)\b', ' ', t); return ' '.join(t.split())
def number_of(name, T):
    n = words(re.sub(r'^\(|\)$', '', re.sub(r'(?<=[a-z)])[lr]$', '', name))); n = re.sub(r'\)$', '', n)
    for a, b in SAME.items():
        if all(w in n.split() or w in n for w in a.split()): n = n + ' ' + b; break
    w = set(n.split()) - {'of'}; c = [(len(t), i) for i, t in enumerate(T) if t <= w]; return max(c)[1] if c else -1
FAMILY = {'Lumbrical_muscles_of_foot': (0, ['First lumbrical of foot', 'Second lumbrical of foot', 'Third lumbrical of foot', 'Fourth lumbrical of foot']), 'Plantar_interossei': (0, ['First plantar interosseous of foot', 'Second plantar interosseous of foot', 'Third plantar interosseous of foot']), 'Rotatores': (1, ['Lumbar rotator', 'Thoracic rotator', 'Cervical rotator'])}      # by distance from the middle, or by height
def muscles():
    names = json.load(open(f'{OLDDIR}/manifest.json'))['muscleNames']; T = [set(words(t).split()) - {'of'} for t in names]; code = open('tools/neuron-limbs.py').read(); X = dict(np=np, trimesh=trimesh, coo_matrix=coo_matrix, dijkstra=__import__('scipy.sparse.csgraph', fromlist=['x']).dijkstra); exec(code[code.index('def graph('):code.index('OUTP = []')], X)       # how fibres run: shared with the Neuron limbs
    L, A = src('mus'); q, K, seen, left = [], [], set(), []
    for x in L:
        n = x['name']
        if x['n'] < 60 or (MSKIP.search(n) and not re.search('fasciae_latae|Iliotibial|Flexor_retinaculum_of_wrist|Tendinous_arch_of_lev', n)): continue
        k = number_of(n, T)
        if k < 0: left.append(n); continue
        P = A[x['off']:x['off'] + x['n']].astype(float); t = np.zeros(len(P))
        for a, c, m in x.get('g', []):
            if m and re.search('tendon|fascia|ligament|capsule', m, re.I): t[a:a + c] = 1
        u, inv = np.unique(np.round(P, 3), axis=0, return_inverse=True); inv = inv.ravel(); F = inv.reshape(-1, 3); F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]; tn = np.bincount(inv, t, len(u)) / np.maximum(1, np.bincount(inv, minlength=len(u))); F = outward(u, F); V = smooth(u, F, 2, 0.4); tn = smooth(tn[:, None], F, 4, 0.5)[:, 0]; m = -1.0 if V[:, 0].mean() < 0 else 1.0; f = X['fibres'](n[:-1], V * [m * 10, 10, 10], F) / 10; f[:, :2] += 40
        fam = next((z for z in FAMILY if re.match(z, n)), None)
        if fam:                                                                                          # one mesh, several named muscles: shared out by place
            lb = trimesh.graph.connected_component_labels(np.vstack([F[:, :2], F[:, 1:]]), len(V)); by, L_ = FAMILY[fam]; cs = np.unique(lb); at = np.array([(abs(V[lb == c]) if by == 0 else V[lb == c]).mean(0)[by] for c in cs]); rk = np.argsort(np.argsort(at)) * len(L_) // len(cs) if by == 0 else np.digitize(at, [103.5, 137.5])
            for c, w in zip(cs, rk): g_ = sub(V, F, lb[F[:, 0]] == c); ix = np.flatnonzero(lb == c); q.append((*g_, np.c_[f, tn][ix])); K.append(names.index(L_[w])); seen.add(K[-1])
            continue
        q.append((V, F, np.c_[f, tn])); K.append(k); seen.add(k)
    M = onto(); V0, F0, m0 = oldwhole('muscles')['muscles']
    for k in sorted(set(range(len(names))) - seen):
        fc = m0[F0[:, 0]] == k
        if fc.sum() < 20: continue
        V, F = weld(*sub(V0, F0, fc)); V = V @ M[:3, :3].T + M[:3, 3]; F = outward(V, F); f = X['fibres']('x', V * 10, F) / 10; f[:, :2] += 40; q.append((V, F, np.c_[f, np.zeros(len(V))])); K.append(k); seen.add(k); print('   from the old pack', names[k], len(F))
    print('  muscles', len(q), 'names drawn', len(seen), 'without a shape', [names[i] for i in range(len(names)) if i not in seen], 'not used', sorted(set(left))[:60]); q = fit(q, 215000, 70); V, F, x = pile(q); mid = np.concatenate([np.full(len(a[0]), k) for a, k in zip(q, K)]); tone = np.concatenate([np.full(len(a[0]), (i * 0.618) % 1) for i, a in enumerate(q)]); o = Organ('muscles'); g = o.add('muscles|M|', V, F, 10 ** 7, relax=0, turn=False); g['fib'] = np.clip(x[:, :3], 0, 80); g['mid'] = mid; o.bake(far=2.4, rays=44); g['C'][:, 1] = x[:, 3]; g['C'][:, 3] = tone; o.write()
if __name__ == '__main__':
    for w in WHICH: globals()[w if w != 'organ' else 'block']()
