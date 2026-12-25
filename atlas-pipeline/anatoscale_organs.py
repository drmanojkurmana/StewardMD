#!/usr/bin/env python3
"""AnatoScale organs from Z-Anatomy (CC BY-SA 4.0, on BodyParts3D), in the same frame as the packs they replace: cm, x to the patient's left, y up, z front.
  node tools/neuron-limbs-src.mjs <FBX> <work>/<vis|ves|ner|bon|mus>     (VisceralSystem100, CardioVascular41, NervousSystem100, SkeletalSystem100, MuscularSystem100)
  python3 atlas-pipeline/anatoscale_organs.py <work> <out dir> heart lungs liver gut organ brain
Writes <out>/<organ>.glb and <organ>.json (parts). Node names stay key|side|fma, so labels, search and CT links keep working.
Corner colour: r light that reaches it, g how near a vessel or groove with fat it is, b edge or hollow, a 1."""
import sys, json, re, struct
import numpy as np, trimesh, fast_simplification
from scipy.sparse import coo_matrix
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
        s.P.append(dict(name=name, V=V, F=F, cover=cover)); return s.P[-1]
    def bake(s, near=None, far=2.0, reach=0.7, rays=64, shell=None, inner=None, skin=None):
        """shell: parts that throw no shade on the others (they are often shown as glass). inner: parts inside a hollow, shaded only by each other."""
        def caster(ok):
            P, F, o = [], [], 0
            for q in s.P:
                if ok(q['name']) and q['name'] != skin: P.append(q['V']); F.append(q['F'] + o); o += len(q['V'])
            return RayMeshIntersector(trimesh.Trimesh(np.vstack(P), np.vstack(F), process=False)) if P else None
        isS = lambda n: bool(shell and re.match(shell, n)); isI = lambda n: bool(inner and re.match(inner, n)); RO, RI, RS = caster(lambda n: not isS(n)), caster(isI), caster(isS); g = (1 + 5 ** 0.5) / 2; i = np.arange(rays) + 0.5; ct = np.sqrt(1 - i / rays); st = np.sqrt(i / rays); th = 2 * np.pi * i * g; tree = cKDTree(np.vstack([q['V'] for q in s.P if near and re.match(near, q['name'])])) if near else None
        for q in s.P:
            R = RS if isS(q['name']) else RI if isI(q['name']) else RO; V, Fq = q['V'], q['F']; N = np.array(trimesh.Trimesh(V, Fq, process=False).vertex_normals); a = np.where(np.abs(N[:, :1]) > 0.8, [[0, 1.0, 0]], [[1.0, 0, 0]]); X = np.cross(N, a); X /= np.linalg.norm(X, axis=1)[:, None] + 1e-9; Y = np.cross(N, X); s_ = np.zeros(len(V))
            for k in range(rays):
                D = X * np.cos(th[k]) * st[k] + Y * np.sin(th[k]) * st[k] + N * ct[k]; O = V + N * 0.02 + D * 0.01; loc, ri, _ = R.intersects_location(O, D, multiple_hits=False); h = np.zeros(len(V)); h[ri] = np.exp(-np.linalg.norm(loc - O[ri], axis=1) / far * 2.2); s_ += h
            ao = smooth((1 - s_ / rays)[:, None], Fq, 1)[:, 0]; e, _ = edges(Fq); L = np.zeros_like(V); d = np.bincount(e.ravel(), minlength=len(V)).astype(float); np.add.at(L, e[:, 0], V[e[:, 1]] - V[e[:, 0]]); np.add.at(L, e[:, 1], V[e[:, 0]] - V[e[:, 1]]); L /= np.maximum(d, 1)[:, None]; size = np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1).mean(); cv = np.clip(0.5 - (L * N).sum(1) / size * 1.2, 0, 1)
            nr = np.exp(-(tree.query(V)[0] / reach) ** 2) if tree is not None and not re.match(near, q['name']) else np.zeros(len(V)); q['C'] = np.c_[ao, nr, cv, np.ones(len(V))]; q['N'] = N
            if q['name'].startswith('eyes'): m = V - (V.min(0) + V.max(0)) / 2; m /= np.linalg.norm(m, axis=1)[:, None]; a_ = np.degrees(np.arccos(np.clip(m[:, 2], -1, 1))); q['C'] = np.c_[np.ones(len(V)), (a_ < 28.5) * 1.0, (a_ < 11) * 1.0, np.ones(len(V))]
    def write(s):
        J = {'asset': {'version': '2.0', 'extras': {'lit': 1}, 'generator': 'anatoscale_organs.py'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'buffers': []}; B = bytearray(); parts = []
        def view(a, tgt): J['bufferViews'].append({'buffer': 0, 'byteOffset': len(B), 'byteLength': a.nbytes, 'target': tgt}); B.extend(a.tobytes()); B.extend(b'\0' * (-len(B) % 4)); return len(J['bufferViews']) - 1
        for q in s.P:
            V, F = q['V'], q['F']; order = np.argsort(V[F].mean(1) @ [1, 97, 0.01]); used, inv = np.unique(F, return_inverse=True); F = inv.reshape(-1, 3); V = V[used]; C = q['C'][used]; lo, hi = V.min(0), V.max(0); c, h = (lo + hi) / 2, float((hi - lo).max() / 2); p = np.round((V - c) / h * 32767).astype('<i2'); p = np.c_[p, np.zeros(len(p), '<i2')].astype('<i2'); pv = view(p, 34962); J['bufferViews'][pv]['byteStride'] = 8
            J['accessors'].append({'bufferView': pv, 'componentType': 5122, 'normalized': True, 'count': len(V), 'type': 'VEC3', 'min': p[:, :3].min(0).tolist(), 'max': p[:, :3].max(0).tolist()}); a0 = len(J['accessors']) - 1
            J['accessors'].append({'bufferView': view(np.clip(np.round(C * 255), 0, 255).astype('u1'), 34962), 'componentType': 5121, 'normalized': True, 'count': len(V), 'type': 'VEC4'}); I = F.ravel().astype('<u2' if len(V) < 65535 else '<u4'); J['accessors'].append({'bufferView': view(I, 34963), 'componentType': 5123 if len(V) < 65535 else 5125, 'count': I.size, 'type': 'SCALAR'})
            at = {'COLOR_0': a0 + 1, 'POSITION': a0}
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
def vessel(o, items, wall, tris, h=0.07, blend=0.40, src_='ves', least=3000, root=None):
    """The atlas pieces, refined to round tubes and fused as solids into one tree with soft forks and no seam, then named again piece by piece. Ends that lead nowhere are cut clean and show their wall. root(point): an end that runs into an organ, it reaches a little further."""
    from scipy.ndimage import distance_transform_edt as edt, gaussian_filter
    from skimage.measure import marching_cubes
    P, ends = [], []
    for i, (n, rx, cl) in enumerate(items):
        V, F = mesh(src_, rx)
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
    for q in rings(V, F):
        c_, t, r = min(ends, key=lambda e: np.linalg.norm(e[0] - V[q].mean(0))); m = V[q].mean(0); u = V[q] - m; u /= np.linalg.norm(u, axis=1)[:, None] + 1e-9; k = len(q); a = np.arange(k); b = np.roll(a, -1); e0, e1, e2 = V[q] - u * wall * 0.30 + t * wall * 0.22, V[q] - u * wall, inside(V[q] - t * 0.6 * min(1, r)); A += [e0, e1, e2]; w = [q, n + a, n + k + a, n + 2 * k + a]; n += 3 * k
        for x, y in zip(w[:-1], w[1:]): T += [np.c_[x[b], x[a], y[a]], np.c_[x[b], y[a], y[b]]]
    V, F = np.vstack(A), np.vstack(T); ce = V[F].mean(1); who = np.array([q[2] for q in P])[np.argmin([cKDTree(q[0][q[1]].mean(1)).query(ce)[0] for q in P], 0)]; nb = cKDTree(ce).query(ce, k=9)[1]
    for _ in range(2): who = np.array([np.bincount(who[r]).argmax() for r in nb])
    print('  ', items[0][0], 'pieces', len(P), 'open ends', len(ends), 'triangles', len(F))
    for i, (n, _, _) in enumerate(items):
        if (who == i).any(): o.add(n, *sub(V, F, who == i), 10 ** 6, relax=0, turn=False)
def heart():
    o = Organ('heart'); v = lambda rx: mesh('ves', rx)
    for n, rx, t in (('rv|R|FMA7274-rv', 'Right_ventricle', 15000), ('lv|L|FMA7274-lv', 'Left_ventricle', 15000), ('ra|R|FMA7274-ra', 'Right_atrium', 12000), ('la|L|FMA7274-la', 'Left_atrium', 8000)): o.add(n, *v(rx), t, relax=3, turn=False)
    vessel(o, [('aorta|M|FMA3736', 'Ascending_aorta', None), ('aorta|M|FMA3768', 'Aortic_arch', None), ('aorta|M|FMA3784', 'Thoracic_aorta', (1, 112.0, True)), ('aorta|M|FMA3932', 'Brachiocephalic_trunk', (1, 'low', 2.4)), ('aorta|M|FMA4058', 'Left_common_carotid_artery', (1, 'low', 2.2)), ('aorta|M|FMA4694', 'Left_subclavian_artery', (1, 'low', 2.0))], 0.16, 2200, root=lambda c: c[1] < 132.5 and c[2] > 0)
    vessel(o, [('pulmonaryArtery|M|FMA66326', 'Pulmonary_trunk', None), ('pulmonaryArtery|M|', 'Right_pulmonary_artery', None), ('pulmonaryArtery|M|', 'Left_pulmonary_artery', None), ('pulmonaryArtery|M|', 'Bifurcation_of_pulmonary_trunk', None)], 0.12, 2000, root=lambda c: c[1] < 133.5 and c[2] > 3); la = cKDTree(v('Left_atrium')[0]); vessel(o, [('pulmonaryVeins|M|FMA66643', '(Left|Right)_(superior|inferior)_pulmonary_vein', None)], 0.08, 6000, h=0.045, root=lambda c: la.query(c)[0] < 0.6)
    vessel(o, [('svc|M|FMA4720', 'Superior_vena_cava', None)], 0.10, 2600, root=lambda c: c[1] < 135); vessel(o, [('ivc|M|FMA10951', r'Inferior_vena_cava_\(thoracic_part\)', None)], 0.10, 2600, root=lambda c: c[1] > 124)
    for n, rx in (('FMA3802', 'Right_coronary_artery'), ('', 'Right_inferolateral_branch_of_right_coronary_artery'), ('FMA50040', 'Left_coronary_artery'), ('FMA3862', 'Anterior_interventricular_artery'), ('FMA3895', 'Circumflex_artery_of_heart'), ('', 'Septal_branches_of_anterior_interventricular_artery')): o.add('coronaryArteries|M|' + n, *v(rx), 5200, relax=1)
    for n, rx in (('FMA4706', 'Coronary_sinus'), ('FMA4707', 'Great_cardiac_vein'), ('FMA4713', 'Middle_cardiac_vein'), ('', 'Inferior_vein_of_left_ventricle.*')): o.add('cardiacVeins|M|' + n, *v(rx), 4600, relax=1)
    o.add('tricuspid|M|FMA7234', *v('(Inferior|Septal|Anterior|Superior)_leaflet_of_right_atrioventricular_valve'), 4500, relax=1); o.add('mitral|M|FMA7235', *v('(Posterior|Anterior)_leaflet_of_left_atrioventricular_valve'), 3200, relax=1); o.add('pulmonary|M|FMA7246', *v('.*_leaflet_of_pulmonary_valve'), 2600, relax=1); o.add('aorticValve|M|FMA7236', *v('(Left|Right|Non-)_?coronary_leaflet'), 1800, relax=1, fine=1800)
    for n, rx in (('R|FMA7260', 'Anterior_papillary_muscle_of_right_ventricle'), ('R|FMA7261', 'Inferior_papillary_muscle_of_right_ventricle'), ('R|FMA7262', 'Septal_papillary_muscle_of_right_ventricle'), ('L|', 'Inferior_papillary_muscle_of_left_ventricle')): o.add('papillary|' + n, *v(rx), 900, relax=2)
    o.bake(near=r'coronaryArteries|cardiacVeins', far=2.2, reach=0.40, inner='tricuspid|mitral|pulmonary\\||aorticValve|papillary'); o.write()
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
def whole(V, F, rounds=60):
    """Close the holes of a surface and let the patch settle between its edges."""
    F = outward(V, F); d = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); have = {tuple(x) for x in d}; nx = {a: b for a, b in d if (b, a) not in have}; P, T, new = [V], [F], []; n = len(V)
    while nx:
        a = next(iter(nx)); L = []
        while a in nx: b = nx.pop(a); L.append(a); a = b
        if len(L) < 3 or len(L) > 400: continue
        c = V[L].mean(0); k = 14; ids = [np.array(L)]; q = np.array(L)
        for t in np.linspace(0, 1, k)[1:-1]: P.append(V[q] * (1 - t) + c * t); ids.append(np.arange(n, n + len(q))); n += len(q)
        P.append(c[None]); ids.append(np.full(len(q), n)); n += 1
        for u, w in zip(ids[:-1], ids[1:]): u2, w2 = np.roll(u, -1), np.roll(w, -1); T += [np.c_[u2, u, w], np.c_[u2, w, w2]]
        new += [np.concatenate(ids[1:])]
    V2, F2 = np.vstack(P), np.vstack(T); F2 = F2[(F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])]; hold = np.ones(len(V2), bool)
    if new: hold[np.concatenate(new)] = False; V2 = smooth(V2, F2, rounds * 5, 0.9, None, hold); V2 = smooth(V2, F2, 6, 0.5, -0.52)
    return V2, F2
def side_of(n): return 'L' if n[-1] == 'l' or n.startswith('Left') else 'R' if n[-1] == 'r' or n.startswith('Right') else 'M'
def each(o, k, rx, key, tris, side=None, organ=None, **kw):
    """Every mesh of the source that matches becomes a part of its own under one key."""
    for x in src(k)[0]:
        if x['n'] > 60 and re.fullmatch(rx, x['name']): V, F = mesh(k, re.escape(x['name'])); sd = side or side_of(x['name']); o.add(f"{key}|{sd}|{number(organ or o.name, key, sd, V)}", V, F, tris, **kw)
def split(V, F, seeds):
    """One surface shared out: every triangle goes to the seed it is nearest to, so neighbours meet without a gap."""
    ce = V[F].mean(1); return np.argmin([cKDTree(q).query(ce)[0] for q in seeds], 0)
def sub(V, F, f): u, i = np.unique(F[f], return_inverse=True); return V[u], i.reshape(-1, 3)
def big_vessel(o, name, rx, tris, wall=0.12, cl=None, h=0.07): vessel(o, [(name, rx, cl)], wall, tris, h=h)


def thorax(o):
    each(o, 'bon', r'(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth)_rib[lr]', 'ribs', 900, relax=1); each(o, 'bon', r'Manubrium_of_sternum|Body_of_sternum|Xiphoid_process', 'sternum', 1400, side='M', relax=1)
    for sd in 'LR': o.add(f'costalCartilage|{sd}|', *mesh('bon', f'Costal_cartilage_of_.*_rib{sd.lower()}'), 6000, relax=1)
def lungs():
    o = Organ('lungs'); v = lambda rx: mesh('vis', rx)
    for n, rx in (('rul|R|FMA7333', 'Superior_lobe_of_right_lung'), ('rml|R|FMA7383', 'Middle_lobe_of_right_lung'), ('rll|R|FMA7337', 'Inferior_lobe_of_right_lung'), ('lul|L|FMA7370', 'Superior_lobe_of_left_lung'), ('lll|L|FMA7371', 'Inferior_lobe_of_left_lung')): o.add(n, *v(rx), 8000, relax=3)
    o.add('trachea|M|FMA7394', *v('Trachea'), 4500, relax=1); o.add('bronchi|R|FMA7409-R', *v(r'(Right_main_bronchus|Intermediate_bronchusr|Right_.*lobar_bronchus|Middle_lobar_bronchusr|.*_bronchus_of_right_lung_.*)'), 13000, relax=1); o.add('bronchi|L|FMA7409-L', *v(r'(Left_main_bronchus|Left_.*lobar_bronchus|.*_bronchus_of_left_lung.*)'), 11000, relax=1)
    o.add('larynx|M|FMA55099', *mesh('bon', 'Thyroid_cartilage|Cricoid_cartilage|Arytenoid_cartilage[lr]'), 5000, relax=2); o.add('diaphragm|M|FMA13295', *mesh('mus', 'Diaphragm'), 11000, relax=2); o.add('heart|M|FMA7274', *mesh('ves', '(Right|Left)_(ventricle|atrium)'), 9000, relax=2)
    big_vessel(o, 'pulmonaryArteries|M|FMA66326', 'Pulmonary_trunk|Bifurcation_of_pulmonary_trunk|(Right|Left)_pulmonary_artery', 4000); big_vessel(o, 'pulmonaryVeins|M|FMA66643', '(Left|Right)_(superior|inferior)_pulmonary_vein', 3000)
    thorax(o); o.bake(far=3.0, shell='ribs|sternum|costal|diaphragm', inner='heart|bronchi|trachea|larynx|pulmonary'); o.write()

def liver_parts(o, tris):
    V, F = mesh('vis', 'Liver'); F = outward(V, F); V, F = finer(V, F, 24000); V = smooth(V, F, 4, 0.5, -0.52); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=max(0.01, 1 - 2 * tris / len(F)), agg=3); V = V.astype(float); seg = lambda n: mesh('vis', f'.*_segment_of_liver_\\({n}\\)')[0]; who = split(V, F, [np.vstack([seg(k) for k in ('V', 'VI', 'VII', 'VIII')]), np.vstack([seg(k) for k in ('II', 'III', 'IV')]), seg('I')])
    for i, n in enumerate(('rightLobe|M|FMA7197-rightLobe', 'leftLobe|M|FMA7197-leftLobe', 'caudateLobe|M|')): o.add(n, *sub(V, F, who == i), 10 ** 6, relax=0, turn=False)
def liver():
    o = Organ('liver'); liver_parts(o, 12000); o.add('gallbladder|M|FMA7202', *mesh('vis', 'Gallbladder'), 2600, fine=2800, relax=3); o.add('bileDuct|M|', *mesh('vis', 'Bile_duct'), 2000, relax=1); o.add('pancreas|M|FMA7198nsn', *mesh('vis', 'Pancreas'), 5000, relax=1); o.add('duodenum|M|FMA7206', *mesh('vis', 'Duodenum'), 5000, fine=6000, relax=3); o.add('stomach|M|FMA7148', *whole(*mesh('vis', 'Stomach')), 9000, relax=2)
    big_vessel(o, 'ivc|M|FMA10951', r'Inferior_vena_cava_\(.*', 2600, cl=(1, 98.5, True)); big_vessel(o, 'gutVeins|M|FMA14331', 'Hepatic_portal_vein|Splenic_vein|Superior_mesenteric_vein', 5000, wall=0.08, cl=(1, 100.0, True)); o.add('hepaticArtery|M|FMA14771', *mesh('ves', 'Coeliac_trunk|Common_hepatic_artery|Proper_hepatic_artery|Left_gastric_artery'), 2800, relax=2); o.add('spleen|M|FMA7196', *mesh('lym', 'Spleen'), 2600, fine=5000, relax=3)
    o.bake(near='gutVeins', far=3.0, reach=0.3); o.write()
def gut():
    o = Organ('gut'); v = lambda rx: mesh('vis', rx); o.add('liver|M|FMA7197', *v('Liver'), 10000, fine=24000, relax=4, turn=True); o.add('gallbladder|M|FMA7202', *v('Gallbladder'), 1800, fine=2800, relax=3); o.add('stomach|M|FMA7148', *whole(*mesh('vis', 'Stomach')), 8000, relax=2); o.add('esophagus|M|FMA7131', *v('Oesophagus'), 4000, relax=3); o.add('duodenum|M|FMA7206', *v('Duodenum'), 3600, fine=6000, relax=3)
    o.add('spleen|M|FMA7196', *mesh('lym', 'Spleen'), 3000, fine=5000, relax=3); o.add('pancreas|M|FMA7198nsn', *v('Pancreas'), 4000, relax=1); o.add('colon|M|FMA14543nsn', *v('Ascending_colon|Transverse_colon|Descending_colon|Sigmoid_colon'), 26000, relax=2); o.add('taeniae|M|', *v('Omental_taenia|Free_taenia|Mesocolic_taenia'), 5000, relax=1); o.add('appendix|M|FMA14542', *v('Vermiform_appendix'), 900, fine=1000, relax=2)
    for k, f in (('jejunum', 'FMA7207'), ('ileum', 'FMA7208'), ('rectum', 'FMA14544')): o.add(f'{k}|M|{f}', *shape('gut', k), 17000 if k != 'rectum' else 3000, relax=5)
    o.add('veins|M|FMA14331', *mesh('ves', 'Hepatic_portal_vein|Splenic_vein|Superior_mesenteric_vein|Inferior_mesenteric_vein|Middle_colic_vein|Right_colic_vein'), 5500, relax=2); o.add('arteries|M|', *mesh('ves', 'Superior_mesenteric_artery|Inferior_mesenteric_artery|Ileocolic_artery|.*_branch_of_ileocolic_artery|(Right|Middle|Left)_colic_artery|.*_branch_of_left_colic_artery|Coeliac_trunk|Splenic_artery|Left_gastric_artery'), 6500, relax=2)
    o.bake(near='veins|arteries', far=3.0, reach=0.35); o.write()
def block():
    o = Organ('organ'); v = lambda rx: mesh('vis', rx); o.add('liver', *v('Liver'), 12000, fine=24000, relax=4); o.add('gallbladder', *v('Gallbladder'), 2000, fine=2800, relax=3); o.add('stomach', *whole(*mesh('vis', 'Stomach')), 9000, relax=2); o.add('duodenum', *v('Duodenum'), 4600, fine=6000, relax=3); o.add('pancreas', *v('Pancreas'), 5200, relax=1); o.add('spleen', *mesh('lym', 'Spleen'), 4000, fine=5000, relax=3); o.add('kidneys', *v('Kidney[lr]'), 9000, fine=20000, relax=4); o.add('adrenals', *v('Suprarenal_gland[lr]'), 3000, relax=1); o.add('ureters', *v('Ureter[lr]|Renal_pelvis[lr]'), 3000, relax=1)
    big_vessel(o, 'aorta', 'Abdominal_aorta', 3000, wall=0.12); big_vessel(o, 'ivc', r'Inferior_vena_cava_\(.*', 2600, cl=(1, 92.0, True)); big_vessel(o, 'portal', 'Hepatic_portal_vein|Splenic_vein|Superior_mesenteric_vein|Inferior_mesenteric_vein', 5000, wall=0.07); o.add('renalVessels', *mesh('ves', '(Right|Left)_renal_(artery|vein)'), 2600, fine=2600, relax=2)
    c = np.array([0, 0, 0.0]); al = np.vstack([q['V'] for q in o.P]); lo, hi = al.min(0), al.max(0); c = (lo + hi) / 2
    o.bake(near='portal', far=3.0, reach=0.3)
    for q in o.P: q['V'] = q['V'] - c + np.array([0.5, 7.0, -1.4])
    o.write()
def brain():
    o = Organ('brain'); n = lambda rx: mesh('ner', rx); C = np.array([0, 161.2, -0.8]); g = {}
    for x in trimesh.load(f'{W}/raw.glb', process=False).geometry.items(): g[x[0]] = weld(np.asarray(x[1].vertices) / 10 + C, np.asarray(x[1].faces))
    LOBE = {'frontal': r'.*(frontal_gyrus|Orbital_gyri|Gyrus_rectus|Straight_gyrus|Frontomarginal|Transverse_frontopolar|Subcallosal|frontal_sulcus|Suborbital|Orbital_sulc|Olfactory_sulcus|Superior_part_of_precentral|Inferior_part_of_precentral).*l', 'motor': r'(Precentral_gyrus|.*Paracentral.*).*l', 'sensory': r'Postcentral_gyrus.*l', 'parietal': r'.*(parietal|Supramarginal|Angular_gyrus|Precuneus|Postcentral_sulcus|Intraparietal|Subparietal|Sulcus_intermedius).*l', 'temporal': r'.*(emporal).*l', 'occipital': r'.*(ccipital|Cuneus|Calcarine|Lingual).*l', 'cingulate': r'.*(ingul).*l', 'insula': r'.*(nsula).*l'}
    L = [x['name'] for x in src('ner')[0] if x['n'] > 60]; pts = {}
    for k, rx in LOBE.items():
        m = [q for q in L if re.fullmatch(rx, q) and not re.search('nerve|artery|lobe|pole_', q)]; pts[k] = np.vstack([mesh('ner', re.escape(q))[0] for q in m]); print('  ', k, len(m))
    pts['parietal'] = pts['parietal']; keys = list(LOBE); V, F = g['cortex']; F = outward(V, F); V, F = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=1 - 44000 / len(F), agg=7); V = V.astype(float); print('  cortex', len(F)); who = split(V, F, [pts[k] for k in keys]); e, _ = edges(F)
    ce = V[F].mean(1); nb = cKDTree(ce).query(ce, k=13)[1]                                                  # an even border between the lobes: the majority nearby decides
    for _ in range(3): who = np.array([np.bincount(who[r], minlength=len(keys)).argmax() for r in nb])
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
    o = Organ('body'); v = lambda rx: mesh('vis', rx); b = every('bon', lambda n: BONE.fullmatch(n) and not TOOTH.fullmatch(n) and not VERT.fullmatch(n)); print('  bones', len(b)); V, F, _ = pile(fit([(V, outward(V, F), None) for _, V, F in b], 150000, 120)); o.add('skeleton|M|', V, F, 10 ** 7, relax=0, turn=False)
    c = every('bon', lambda n: n.startswith('Costal_cartilage')); V2, F2, _ = pile(fit([(V, outward(V, F), None) for _, V, F in c], 12000)); o.add('costalCartilage|M|', V2, F2, 10 ** 7, relax=0, turn=False)
    V, F = oldwhole('body')['skin'][:2]; M = onto(); o.add('skin|M|FMA7163', V @ M[:3, :3].T + M[:3, 3], F, 60000, relax=1)
    x = trimesh.load(f'{W}/raw.glb', process=False).geometry; C = np.array([0, 161.2, -0.8]); h = {k: weld(np.asarray(x[k].vertices) / 10 + C, np.asarray(x[k].faces)) for k in ('cortex', 'cerebellum', 'stem')}; a = h['cortex']; a = (np.vstack([a[0], a[0] * [-1, 1, 1]]), np.vstack([a[1], a[1][:, ::-1] + len(a[0])])); V, F, _ = pile(fit([(*a, None), (*h['cerebellum'], None)], 44000)); o.add('brain|M|FMA50801', V, F, 10 ** 7, relax=0); o.add('brainstem|M|', *h['stem'], 5000, relax=1)
    o.add('heart|M|FMA7088', *mesh('ves', '(Right|Left)_(ventricle|atrium)'), 16000, relax=3); V, F, _ = pile(fit([(V, F, None) for _, V, F in every('ves', lambda n: re.fullmatch('Right_coronary_artery|Left_coronary_artery|Anterior_interventricular_artery|Circumflex_artery_of_heart|Right_inferolateral_branch.*', n))], 9000)); o.add('coronaryArteries|M|', V, F, 10 ** 7, relax=0)
    o.add('lungs|M|FMA7195', *v('.*_lobe_of_(right|left)_lung'), 22000, relax=3); o.add('trachea|M|FMA7394', *v('Trachea|(Right|Left)_main_bronchus'), 4500, relax=1); o.add('liver|M|FMA7197', *v('Liver'), 9000, fine=24000, relax=4); o.add('gallbladder|M|FMA7202', *v('Gallbladder'), 1600, fine=2800, relax=3); o.add('stomach|M|FMA7148', *whole(*v('Stomach')), 7000, relax=2); o.add('esophagus|M|FMA7131', *v('Oesophagus'), 2500, relax=3); o.add('pancreas|M|FMA7198', *v('Pancreas'), 3600, relax=1); o.add('duodenum|M|FMA7206', *v('Duodenum'), 3200, fine=6000, relax=3)
    A, B_ = shape('gut', 'jejunum'), shape('gut', 'ileum'); o.add('smallint|M|FMA7200', np.vstack([A[0], B_[0]]), np.vstack([A[1], B_[1] + len(A[0])]), 26000, relax=5); A, B_ = v('Ascending_colon|Transverse_colon|Descending_colon|Sigmoid_colon'), shape('gut', 'rectum'); o.add('colon|M|FMA7201', np.vstack([A[0], B_[0]]), np.vstack([A[1], B_[1] + len(A[0])]), 20000, relax=2); o.add('spleen|M|FMA7196', *mesh('lym', 'Spleen'), 2600, fine=5000, relax=3); o.add('kidneys|M|FMA7203', *v('Kidney[lr]'), 7000, fine=20000, relax=4); o.add('bladder|M|FMA15900', *v('Urinary_bladder'), 2600, fine=5000, relax=3)
    vessel(o, [('aorta|M|FMA3734', 'Ascending_aorta|Aortic_arch|Thoracic_aorta|Abdominal_aorta', None), ('aorta|M|', 'Brachiocephalic_trunk', (1, 'low', 2.0)), ('aorta|M|', 'Left_common_carotid_artery', (1, 'low', 1.8)), ('aorta|M|', 'Left_subclavian_artery', (1, 'low', 1.6))], 0.14, 2400, h=0.09, root=lambda c: c[1] > 128); a = o.P[-4:]; big_vessel(o, 'ivc|M|FMA10951', r'Inferior_vena_cava_\(.*', 3000, h=0.09); big_vessel(o, 'portal|M|FMA50735', 'Hepatic_portal_vein|Splenic_vein|Superior_mesenteric_vein|Inferior_mesenteric_vein', 5000, wall=0.07, h=0.08)
    o.bake(near='coronary', far=2.6, reach=0.42, rays=44, shell='skeleton|costal', inner='brain', skin='skin|M|FMA7163'); o.write()
def body_extra():
    o = Organ('body_extra'); b = every('bon', lambda n: VERT.fullmatch(n)); print('  vertebrae', len(b)); V, F, _ = pile(fit([(V, outward(V, F), None) for _, V, F in b], 46000, 700)); o.add('vertebrae|M|', V, F, 10 ** 7, relax=0, turn=False); V, F, _ = pile(fit([(V, outward(V, F), None) for _, V, F in every('joi', lambda n: n.startswith('Intervertebral_disc'))], 9000, 120)); o.add('discs|M|', V, F, 10 ** 7, relax=0, turn=False)
    V, F, _ = pile(fit([(V, outward(V, F), None) for _, V, F in every('bon', lambda n: TOOTH.fullmatch(n))], 12000, 150)); o.add('teeth|M|', V, F, 10 ** 7, relax=0, turn=False); o.add('ureters|M|', *mesh('vis', 'Ureter[lr]|Renal_pelvis[lr]'), 2600, relax=1); o.add('adrenals|M|', *mesh('vis', 'Suprarenal_gland[lr]'), 2400, relax=1); o.add('nasalcart|M|', *mesh('bon', '.*(nasal|alar).*cartilage.*'), 2400, relax=1); o.add('larynx|M|FMA55099', *mesh('bon', 'Thyroid_cartilage|Cricoid_cartilage|Hyoid_bone|Arytenoid_cartilage[lr]'), 5000, relax=2); o.bake(far=2.6, rays=48); o.write()
def vessels():
    o = Organ('vessels'); no = re.compile(r'(?i)coronary|cardiac|aort|vena_cava|pulmon|ventric|atri|leaflet|papill|valve|intrarenal|portal|splenic_vein|mesenteric_vein|septal|heart|interventr|circumflex_artery_of_heart|cusp|chord|sinus_of'); ve = re.compile(r'(?i)vein|venous|sinus|vena')
    for key, pick in (('artbranch', lambda n: not ve.search(n)), ('veinbranch', lambda n: ve.search(n))):
        q = [(V, F) for n, V, F in every('ves', lambda n: not no.search(n) and pick(n))]; A = np.array([trimesh.Trimesh(V, F, process=False).area for V, F in q]); keep = np.argsort(-A)[:int(len(A) * 0.86)]; print('  ', key, len(keep), 'of', len(q)); V, F, _ = pile(fit([(q[i][0], outward(*q[i]), None) for i in keep], 62000, 90)); o.add(f'{key}|M|', V, F, 10 ** 7, relax=0, turn=False)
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
