#!/usr/bin/env python3
"""Otós larynx: what grows on the cords. Each growth is melted into the shape of tools/otos-larynx-form.py, and only the part
of the surface that it changes is kept, so it lies on the cord without a seam. Drawn for the patient's right cord; the view
mirrors it for the left. Dev only.  python3 tools/otos-larynx-growths.py raw.glb malacia.glb swollen.glb   then gltf-transform meshopt, as for the larynx.
Vertex colour: R = light, G = lobes (hollow to crown), B = vocal cord, A = how much of the place is growth."""
import importlib, os, sys
import numpy as np, trimesh, fast_simplification
from skimage.measure import marching_cubes
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); form = importlib.import_module('otos-larynx-form'); ss, smin, smax, ell, edge, noise = form.ss, form.smin, form.smax, form.ell, form.edge, form.noise
E = lambda a: float(edge(np.array([a]))[0])
def balls(P, k):                             # P: (x, a, z, radius)
    def f(x, a, z):
        d = None
        for c in P: q = np.sqrt((x - c[0]) ** 2 + (a - c[1]) ** 2 + (z - c[2]) ** 2) - c[3]; d = q if d is None else smin(d, q, k)
        return d
    return f
def lumps(seed, spots, n, r, spread, k):     # a bunch of small lobes round some spots (a, out, up, reach)
    rng = np.random.default_rng(seed); P = []
    for a, o, u, w in spots:
        for _ in range(n): d = rng.normal(size=3); d /= np.linalg.norm(d); d *= w * rng.uniform(0.5, 1.0) ** 0.5; aa = min(9.0, a + d[1] * spread); P.append((max(E(aa) + o + d[0], 0.15), aa, u + d[2] * 0.8, rng.uniform(*r)))
    return balls(P, k)
def tube(P, k=0.6):                          # a boggy roll along the edge: (a, out, up, radius)
    Q = [(E(a) + o, a, u) for a, o, u, r in P]; return lambda x, a, z: form.limb(x, a, z, Q, [p[3] for p in P], k)

nod = lambda x, a, z: ell(x, a, z, (E(4.3) + 0.35, 4.3, -0.35), (1.0, 1.35, 0.95))
pol = lambda x, a, z: smin(ell(x, a, z, (E(4.2) - 1.0, 4.0, 0.35), (1.95, 2.05, 1.8)), ell(x, a, z, (E(4.2) + 0.5, 4.2, -0.2), (1.3, 1.5, 1.0)), 0.9) + 0.10 * noise(x, a, z, 1.3, 4)
cys = lambda x, a, z: ell(x, a, z, (E(3.6) + 1.15, 3.6, -0.55), (1.95, 2.7, 1.55))
gra = lambda x, a, z: smin(smin(ell(x, a, z, (E(-3.2) - 0.7, -3.3, 0.9), (1.9, 1.7, 1.8)), ell(x, a, z, (E(-6.0) - 0.4, -5.9, 1.3), (1.8, 1.6, 1.9)), 0.35), ell(x, a, z, (E(-4.6) + 0.8, -4.7, 0.5), (1.6, 2.4, 1.3)), 0.6) + 0.12 * noise(x, a, z, 1.5, 8)
stem = tube([(8.4, 0.7, 0.2, 0.7), (6.4, 0.5, 0.3, 1.35), (4.6, 0.4, 0.3, 1.5), (2.7, 0.7, 0.1, 0.95)], 0.8); isle = lambda x, a, z: ell(x, a, z, (E(-0.3) + 0.5, -0.3, 0.1), (1.1, 1.3, 1.0)); mound = lambda x, a, z: np.minimum(stem(x, a, z), isle(x, a, z))
def fronds(seed, gap, r):                    # small round fronds packed all over the mounds, like a mulberry
    rng = np.random.default_rng(seed); v = surf(lambda p: mound(p[..., 0], p[..., 1], p[..., 2]), 0.25, [(-1, 8), (-3, 9.9), (-2.5, 3)]).vertices; v = v[rng.permutation(len(v))]; v = v[(form.field(v) > -0.3) & (v[:, 0] > 0.1)]; P = []
    for q in v:
        if all((q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2 > gap * gap for c in P): P.append((*q, rng.uniform(*r)))
    return balls(P, 0.10)
FR = {}
def pap(seed, gap):
    def f(x, a, z):
        if seed not in FR: FR[seed] = fronds(seed, gap, (0.42, 0.72))
        return smin(FR[seed](x, a, z), mound(x, a, z), 0.12)
    return f
def mas(x, a, z):
    d = smin(ell(x, a, z, (E(5.0) + 0.3, 5.2, 0.1), (2.1, 3.0, 1.9)), ell(x, a, z, (E(1.6) + 0.2, 1.7, 0.4), (2.7, 3.2, 2.3)), 1.0); d = smin(d, lumps(5, [(6.6, 0.0, 0.7, 1.4), (3.2, -0.4, 0.9, 2.2), (0.2, 0.3, 1.0, 2.0)], 9, (0.6, 1.15), 1.2, 0.35)(x, a, z), 0.7)
    d = d + 0.16 * noise(x, a, z, 2.6, 3) + 0.10 * noise(x, a, z, 4.6, 9); return smax(d, -(np.sqrt((x - E(2.6) - 0.3) ** 2 + ((a - 2.8) / 1.5) ** 2 + (z - 3.6) ** 2) - 1.5), 0.5)   # with an ulcer in the middle
def pla(x, a, z):                            # leukoplakia: the skin itself, a third of a millimetre thicker, with a ragged border
    p = np.stack([x, a, z], -1); o = x - edge(a); q = np.sqrt(((o - 1.2) / 2.0) ** 2 + ((a - 1.8) / 3.5) ** 2 + ((z - 0.1) / 1.4) ** 2) + 0.13 * noise(x, a, z, 2.2, 6); return form.field(p) - 0.30 * ss(1.0, 0.74, q) * (1 + 0.28 * noise(x, a, z, 3.4, 2)) + 0.02
REI = [(8.2, 0.6, -0.2, 0.6), (6.6, 0.35, -0.1, 1.3), (4.4, 0.15, 0.0, 1.95), (1.8, 0.1, 0.05, 2.25), (-0.6, 0.3, 0.0, 2.0), (-2.8, 0.8, -0.1, 1.2)]
rei = lambda x, a, z: tube(REI, 0.9)(x, a, z) + 0.16 * noise(x, a, z, 0.8, 12)
rel = lambda x, a, z: tube([(a, o + 0.12, u, r * f) for (a, o, u, r), f in zip(REI, (1, 1.05, 0.9, 0.86, 1.02, 1.05))], 0.9)(x, a, z) + 0.18 * noise(x, a, z, 0.85, 31)
#        shape, how softly it melts into the cord, box in a, box in z, triangles
KINDS = {'nodules': (nod, 0.7, (1.5, 7), (-2.6, 1.6), 1500), 'polyp': (pol, 0.55, (0, 8), (-3.2, 3.6), 3200), 'cyst': (cys, 1.1, (-1, 8), (-3.4, 2.4), 2600), 'granuloma': (gra, 0.6, (-10.5, 0.5), (-2.6, 5), 4200), 'papilloma': (pap(4, 0.80), 0.22, (-4, 9.9), (-3.2, 4.2), 11000), 'papillomaL': (pap(9, 0.86), 0.22, (-4, 9.9), (-3.2, 4.2), 11000), 'mass': (mas, 0.5, (-4, 9.9), (-3.8, 5), 8000), 'plaque': (pla, 0.05, (-3.5, 7), (-2.2, 1.9), 5000), 'reinke': (rei, 0.9, (-5.5, 9.9), (-3.4, 3.2), 5000), 'reinkeL': (rel, 0.9, (-5.5, 9.9), (-3.4, 3.2), 5000)}
only = list(KINDS)

def surf(f, h, box):
    ax = [np.arange(lo, hi + h, h) for lo, hi in box]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1); v, t, _, _ = marching_cubes(np.stack([f(g) for g in G]).astype(np.float32), 0, spacing=(h,) * 3); v = v + [b[0] for b in ax]
    for _ in range(2): d = f(v); g = gr(f, v); v = v - np.clip(d / np.maximum(0.25, (g * g).sum(1)), -0.12, 0.12)[:, None] * g
    m = trimesh.Trimesh(v, t, process=False); return trimesh.Trimesh(v, t[:, ::-1], process=False) if (m.face_normals * g[t[:, 0]]).sum(1).mean() < 0 else m
gr = lambda f, v: np.stack([f(v + e) - f(v - e) for e in np.eye(3) * 0.02], -1) / 0.04
base = surf(form.field, 0.4, [(-15, 15), (-16, 16), (-12, 16)]); scene = trimesh.Scene()
K = 128; u = (np.arange(K) + 0.5) / K; w = 2 * np.pi * ((np.arange(K) * 0.61803398875) % 1); HEMI = np.stack([np.sqrt(u) * np.cos(w), np.sqrt(u) * np.sin(w), np.sqrt(1 - u)], 1)
for name in only:
    g, k, A, Z, target = KINDS[name]; grow = lambda p: g(p[..., 0], p[..., 1], p[..., 2]); both = lambda p: smin(form.field(p), grow(p), k); X = (-3.4 if name in ('polyp', 'granuloma', 'mass', 'reinke', 'reinkeL') else -0.4, 9.5)
    m = surf(both, 0.14, [X, A, Z]); v = np.asarray(m.vertices); raised = form.field(v)   # how far the new surface stands off the old one
    on = raised > 0.012; F = m.faces[on[m.faces].any(1)]
    for _ in range(3): on = np.zeros(len(v), bool); on[F.ravel()] = True; F = m.faces[on[m.faces].any(1)]       # and a narrow skirt round it
    m = trimesh.Trimesh(v, F, process=False); m.remove_unreferenced_vertices(); m = max(m.split(only_watertight=False), key=lambda q: q.area) if name in ('nodules', 'polyp', 'cyst', 'granuloma', 'mass', 'reinke', 'reinkeL') else m
    V, T = fast_simplification.simplify(m.vertices.astype(np.float32), m.faces.astype(np.int32), target_count=min(target, int(0.95 * len(m.faces))), agg=3); V = V.astype(float); d = both(V); n = gr(both, V); V = V - np.clip(d / np.maximum(0.25, (n * n).sum(1)), -0.05, 0.05)[:, None] * n; n = gr(both, V); n /= np.linalg.norm(n, axis=1)[:, None]
    off = form.field(V); V = V + n * (0.03 * (1 - ss(0.0, 0.08, off)))[:, None]                                   # the skirt lies a hair above the cord
    t1 = np.cross(n, np.where(np.abs(n[:, [2]]) < 0.8, [[0, 0, 1.0]], [[1.0, 0, 0]])); t1 /= np.linalg.norm(t1, axis=1)[:, None]; t2 = np.cross(n, t1); occ = np.zeros(len(V)); every = trimesh.util.concatenate([base, m])
    for r in HEMI:
        q, ri, _ = every.ray.intersects_location(V + n * 0.07, r[0] * t1 + r[1] * t2 + r[2] * n, multiple_hits=False); occ[ri] += np.exp(-np.linalg.norm(q - V[ri], axis=1) / 5)
    ao = np.clip((1 - occ / K - 0.12) / 0.62, 0, 1); h = 0.22; crown = 0.5 + 0.5 * np.tanh((sum(both(V + e) + both(V - e) for e in np.eye(3) * h) - 6 * both(V)) / h ** 2 * 0.22 - 0.25)      # round crowns high, clefts low
    o = V[:, 0] - edge(V[:, 1]); wd = 1.3 + 3.4 * ss(-6.2, -1.5, V[:, 1]); cord = ss(wd, wd - 1.1, o) * ss(-3.0, -1.7, V[:, 2]) * ss(1.5, 0.8, V[:, 2]) * ss(-6.2, -3.4, V[:, 1]); cord = np.maximum(cord, ss(0.1, 0.4, off) * ss(-6.2, -3.4, V[:, 1])); mask = ss(0.02, 0.10 if name == 'plaque' else 0.45, off)
    q = trimesh.Trimesh(V, T, vertex_normals=n, process=False); q.visual = trimesh.visual.ColorVisuals(q, vertex_colors=(np.clip(np.stack([ao, crown, cord, mask], 1), 0, 1) * 255).round().astype(np.uint8)); scene.add_geometry(q, node_name=name, geom_name=name); print(name, len(V), len(T), 'raised', off.max().round(2), 'crown', np.percentile(crown, [5, 50, 95]).round(2), V.min(0).round(1), V.max(0).round(1))
for path in sys.argv[2:]:                    # whole larynxes of another shape travel in the same file
    q = max(trimesh.load(path, process=False).geometry.values(), key=lambda g: len(g.faces)); name = os.path.basename(path).split('.')[0]; scene.add_geometry(q, node_name=name, geom_name=name)
scene.export(sys.argv[1], include_normals=True)
