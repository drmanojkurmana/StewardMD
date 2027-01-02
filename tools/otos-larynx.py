#!/usr/bin/env python3
"""Otós larynx: mesh the shape in tools/otos-larynx-form.py into the surface the Scope Lab draws (otos-larynx.mjs), and
write the same shape as a closed solid for the 3D Builds design "Larynx and vocal cords". Dev only; nothing here ships.
  pip install trimesh embreex scipy networkx libigl fast-simplification scikit-image      npm i @gltf-transform/cli
  python3 tools/otos-larynx.py raw.glb [lining.stl]
  gltf-transform meshopt raw.glb otos/scope/larynx-1.glb --level medium
  OTOS_FORM=malacia OTOS_TRIS=20000 python3 tools/otos-larynx.py malacia.glb     (and the same with "swollen";
  both go into the growths file, see otos-larynx-growths.py)
Vertex colour: R = how open the place is to the light, G = curvature (0.5 flat, more = ridge), B = vocal cord, A = the collar round the inlet (epiglottis, folds, arytenoids)."""
import importlib, os, sys
import igl, numpy as np, trimesh, fast_simplification
from scipy.sparse import coo_matrix, diags
from skimage.measure import marching_cubes
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); form = importlib.import_module('otos-larynx-form'); ss = form.ss

out = sys.argv[1]
def mesh(f, h, box):                         # the zero level of f, each point then walked onto it
    ax = [np.arange(lo, hi + h, h) for lo, hi in box]; V = np.empty([len(b) for b in ax], np.float32)
    for i, x in enumerate(ax[0]): V[i] = f(np.stack(np.meshgrid([x], ax[1], ax[2], indexing='ij'), -1)[0])
    v, t, _, _ = marching_cubes(V, 0, spacing=(h,) * 3); v = v + [b[0] for b in ax]
    for _ in range(2): d = f(v); g = np.stack([f(v + e) - f(v - e) for e in np.eye(3) * 0.03], -1) / 0.06; v = v - np.clip(d / np.maximum(0.25, (g * g).sum(1)), -0.3, 0.3)[:, None] * g
    m = trimesh.Trimesh(v, t, process=False); return trimesh.Trimesh(v, t[:, ::-1], process=False) if (m.face_normals * g[t[:, 0]]).sum(1).mean() < 0 else m
if len(sys.argv) > 2:                        # the solid: the same surface with a skin of tissue 2.6 mm thick behind it
    def solid(p):
        x, a, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; th = np.arctan2(x, a - form.C0); r = np.hypot(x, a - form.C0); up = ss(-17, -4, z); lo = form.R_in(np.stack([np.clip(z, -70, 36), th], -1)) + 2.8; hi = np.interp(th, form.TH, form.WALL) + 2.6
        return form.smax(form.smax(form.field(p), (r - (lo + (hi - lo) * up)) * 0.8, 0.8), np.maximum(z - 31, -44 - z), 0.8)
    s = mesh(solid, 0.45, [(-25, 25), (-25, 33), (-46, 33)]); s = max(s.split(only_watertight=False), key=lambda q: q.area)
    import manifold3d as mf; k = mf.Manifold(mf.Mesh(np.asarray(s.vertices, np.float32), np.asarray(s.faces, np.uint32))).simplify(0.02).to_mesh(); s = trimesh.Trimesh(np.asarray(k.vert_properties)[:, :3] * [-1, -1, 1], np.asarray(k.tri_verts)); s.export(sys.argv[2]); print('solid', len(s.faces), 'closed', s.is_watertight, s.bounds.round(1).tolist())
m = mesh(form.field, 0.3, [(-23, 23), (-23, 32), (-68, 34)]); print('in', len(m.faces))

def lap(mesh):
    e = mesh.edges_unique; n = len(mesh.vertices); i = np.r_[e[:, 0], e[:, 1]]; j = np.r_[e[:, 1], e[:, 0]]
    A = coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr(); return diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
L = lap(m); v = m.vertices.copy()
for _ in range(3): v += 0.5 * (L @ v - v); v -= 0.53 * (L @ v - v)
m = trimesh.Trimesh(v, m.faces, process=False)

# keep only what a scope could ever see: rays from points down the middle of the airway and above it
eyes = np.array([[x, y, z] for z in (70, 45, 30) for x in (-12, 0, 12) for y in (-10, 0, 12, 22)] + [[x, y, z] for z in (14, 6) for x in (-11, 0, 11) for y in (-6, 0)] + [[0, y, z] for z in (0, -8, -20, -35, -50, -62) for y in (-4, 1)] + [[s * 1.5, 0, z] for s in (-1, 1) for z in (1.5, -0.8, -2)], float)
c = m.triangles_center + m.face_normals * 0.02; seen = np.zeros(len(c), bool)
for e in eyes:
    todo = np.where(~seen)[0]; d = e - c[todo]; r = np.linalg.norm(d, axis=1); f = (d * m.face_normals[todo]).sum(1) > 0; todo, d, r = todo[f], d[f] / r[f, None], r[f]
    if len(todo): hit = m.ray.intersects_any(c[todo], d); seen[todo[~hit]] = True
inner = (np.abs(m.triangles_center[:, 0]) < 17.5) & (m.triangles_center[:, 2] > -66) & (np.abs(m.triangles_center[:, 1]) < 14) & (m.triangles_center[:, 2] < 16)
F = m.face_adjacency
for _ in range(14):  # grow into folds that no eye reached (the ventricles)
    g = seen.copy(); a = seen[F[:, 0]] | seen[F[:, 1]]; g[F[a].ravel()] = True; seen = seen | (g & inner)
m.update_faces(seen); m.remove_unreferenced_vertices(); m = max(m.split(only_watertight=False), key=lambda p: p.area); print("seen", len(m.faces))
dense = m; Ld = lap(dense); N = dense.vertex_normals.copy()
for _ in range(2): N = 0.5 * N + 0.5 * (Ld @ N)
N /= np.linalg.norm(N, axis=1)[:, None]
e = dense.edges_unique; n = len(dense.vertices); dv = dense.vertices[e[:, 0]] - dense.vertices[e[:, 1]]; dn = N[e[:, 0]] - N[e[:, 1]]; k = (dv * dn).sum(1) / np.maximum(1e-9, (dv * dv).sum(1))
H = np.bincount(np.r_[e[:, 0], e[:, 1]], np.r_[k, k], n) / np.maximum(1, np.bincount(np.r_[e[:, 0], e[:, 1]], minlength=n))
for _ in range(10): H = 0.4 * H + 0.6 * (Ld @ H)

# fewer triangles, then more again where the surface has to stretch: the cords, the folds above them and the arytenoids
target = int(os.environ.get('OTOS_TRIS', 42000))
V, T = fast_simplification.simplify(dense.vertices.astype(np.float32), dense.faces.astype(np.int32), target_count=target, agg=4)
T = T.astype(np.int64); dF = np.asarray(dense.faces, np.int64)
def onto(p):  # nearest place on the fine surface: point, normal, curvature
    _, f, q = igl.point_mesh_squared_distance(p, np.asarray(dense.vertices), dF); w = trimesh.triangles.points_to_barycentric(dense.triangles[f], q); w = np.clip(np.nan_to_num(w, nan=1 / 3), 0, 1); w /= w.sum(1)[:, None]
    nn = (N[dF[f]] * w[..., None]).sum(1); return q, nn / np.maximum(1e-9, np.linalg.norm(nn, axis=1))[:, None], (H[dF[f]] * w).sum(1)
V = onto(V.astype(float))[0]
def size(p):
    x, a, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    cord = ss(9.5, 8, x) * ss(-7, -5.5, a) * ss(11.5, 10.3, a) * ss(-4.5, -3, z) * ss(4, 2.6, z)
    return 1.6 - (1.28 if form.EDGE_FINE else 0.95) * cord - 0.7 * (1 - cord) * ss(15, 12, x) * ss(-9, -5, z) * ss(27, 22, z)
for _ in range(6):
    E = np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1); U, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.reshape(3, -1).T; mid = (V[U[:, 0]] + V[U[:, 1]]) / 2
    cut = np.linalg.norm(V[U[:, 0]] - V[U[:, 1]], axis=1) > size(mid) * 1.35
    if not cut.any(): break
    q = onto(mid[cut])[0]; new = np.full(len(U), -1); new[cut] = len(V) + np.arange(cut.sum()); V = np.r_[V, q]; R = []
    for t, w in zip(T, new[inv]):
        s = w >= 0; c3 = s.sum()
        if c3 == 0: R.append(t); continue
        if c3 == 3: R += [[t[0], w[0], w[2]], [w[0], t[1], w[1]], [w[2], w[1], t[2]], [w[0], w[1], w[2]]]; continue
        if c3 == 1: j = int(np.argmax(s)); a, b, c0 = t[j], t[(j + 1) % 3], t[(j + 2) % 3]; R += [[a, w[j], c0], [w[j], b, c0]]; continue
        j = int(np.argmin(s)); a, b, c0 = t[j], t[(j + 1) % 3], t[(j + 2) % 3]; p, r = w[(j + 1) % 3], w[(j + 2) % 3]; R += [[a, b, p], [a, p, r], [r, p, c0]]
    T = np.array(R, np.int64)
V, nor, cur = onto(V); print("out", len(V), len(T))

# light reaching each place: 160 rays over the half sphere, stopped at 22 mm
rng = np.random.default_rng(3); K = 160; u1, u2 = (np.arange(K) + 0.5) / K, rng.random(K); u2 = (np.arange(K) * 0.61803398875) % 1
h = np.stack([np.sqrt(u1) * np.cos(2 * np.pi * u2), np.sqrt(u1) * np.sin(2 * np.pi * u2), np.sqrt(1 - u1)], 1); t1 = np.cross(nor, np.where(np.abs(nor[:, [2]]) < 0.8, [[0, 0, 1.0]], [[1.0, 0, 0]])); t1 /= np.linalg.norm(t1, axis=1)[:, None]; t2 = np.cross(nor, t1)
occ = np.zeros(len(V))
for r in h:
    dr = r[0] * t1 + r[1] * t2 + r[2] * nor; loc, ri, _ = dense.ray.intersects_location(V + nor * 0.06, dr, multiple_hits=False); dist = np.linalg.norm(loc - V[ri], axis=1); occ[ri] += np.exp(-dist / 6.5)
ao = np.clip(1 - occ / K, 0, 1); lo = trimesh.Trimesh(V, T, process=False); Lo = lap(lo); ao = 0.5 * ao + 0.5 * (Lo @ ao); ao = np.clip((ao - 0.12) / 0.62, 0, 1)

x, a, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; o = x - form.edge(a); w = 1.3 + 3.4 * ss(-6.2, -1.5, a)
cord = ss(w, w - 1.1, o) * ss(-3.0, -1.7, z) * ss(1.5, 0.8, z) * ss(-6.2, -3.4, a) * ss(10.4, 9.7, a)
th = np.arctan2(x, a - form.C0); rr = np.hypot(x, a - form.C0); g = np.stack([np.clip(z, -70, 36), th], 1); leaf = ss(5, 11, z) * ss(3.6, 0.2, np.abs(rr - (form.R_in(g) + form.R_out(g)) / 2) - (form.R_out(g) - form.R_in(g)) / 2)
colour = np.stack([ao, 0.5 + 0.5 * np.tanh(cur * 1.1), cord, leaf], 1)
g = trimesh.Trimesh(V, T, vertex_normals=nor, process=False); g.visual = trimesh.visual.ColorVisuals(g, vertex_colors=(np.clip(colour, 0, 1) * 255).round().astype(np.uint8)); g.export(out, include_normals=True)
