#!/usr/bin/env python3
"""EndoVision: the throat the endoscope passes on its way in, cut from the sculpted Otós larynx (otos-larynx-form.py) down to
the closed slit behind it that leads into the gullet. Dev only; it writes assets/endolab/throat.bin, read by endolab-gl.js.
  python3 tools/endolab-throat.py assets/endolab/throat.bin          (same packages as tools/otos-larynx.py)
Frame, mm: x to the right, a to the front, z up towards the mouth; moved so that the slit is at x = a = 0.
File, little endian: 'THR1', u16 points, u16 triangles, f32 x 128 rim (how far the top edge lies from the slit line, every
1/128 of a turn from the front, clockwise), i16 x 3 per point (1/500 mm), u8 x 4 per point (light, curvature, cord, how near
the slit's edge), u16 x 3 per triangle."""
import importlib, os, struct, sys
import igl, numpy as np, trimesh, fast_simplification
from scipy.sparse import coo_matrix, diags
from skimage.measure import marching_cubes
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); form = importlib.import_module('otos-larynx-form'); ss, smin, smax = form.ss, form.smin, form.smax
A0, TOP, END = -17.4, 30.5, -13.0           # where the slit lies, where the mesh starts and where the slit's edge is
def field(p):
    x, a, z = p[..., 0], p[..., 1], p[..., 2]; back = 2.6 * ss(-13, -17, a) * ss(-7, 6, z); t = form.field(np.stack([x, a + back, z], -1), fine=False)      # the back wall stands off a little
    slit = np.sqrt((x / 6.2) ** 2 + ((a - A0 - 0.004 * x * x) / 1.25) ** 2) - 1; return smax(t, -np.maximum(slit * 1.2, z + 7.5), 0.9)
h = 0.45; ax = [np.arange(-23, 23 + h, h), np.arange(-24, 32 + h, h), np.arange(-34, 32 + h, h)]; V = np.stack([field(np.stack(np.meshgrid([x], ax[1], ax[2], indexing='ij'), -1)[0]) for x in ax[0]]).astype(np.float32)
v, f, _, _ = marching_cubes(V, 0, spacing=(h,) * 3); v = v + [b[0] for b in ax]
gr = lambda v: np.stack([field(v + e) - field(v - e) for e in np.eye(3) * 0.05], -1) / 0.1
for _ in range(2): d = field(v); g = gr(v); v = v - np.clip(d / np.maximum(0.25, (g * g).sum(1)), -0.3, 0.3)[:, None] * g
if (trimesh.Trimesh(v, f, process=False).face_normals * g[f[:, 0]]).sum(1).mean() < 0: f = f[:, ::-1]
c = v[f].mean(1); slit = (np.abs(c[:, 0]) < 9) & (np.abs(c[:, 1] - A0) < 3.2); f = f[(c[:, 2] < TOP) & (c[:, 2] > np.where(slit, END, -33.5))]
m = trimesh.Trimesh(v, f, process=False); m.remove_unreferenced_vertices()
# keep what the scope can see on its way: down the middle first, then along the back wall
eyes = np.array([[x, a, z] for z in (60, 45, 34) for x in (-6, 0, 6) for a in (-14, -4, 6)] + [[x, A0 + 1.0, z] for z in (28, 20, 12, 5, 0, -6) for x in (-2, 0, 2)] + [[0, -2, z] for z in (12, 0, -8, -20)], float); eyes = eyes[field(eyes) > 0.2]
c = m.triangles_center + m.face_normals * 0.03; seen = np.zeros(len(c), bool)
for e in eyes:
    todo = np.where(~seen)[0]; d = e - c[todo]; r = np.linalg.norm(d, axis=1); q = (d * m.face_normals[todo]).sum(1) > 0; todo, d = todo[q], d[q] / r[q, None]
    if len(todo): seen[todo[~m.ray.intersects_any(c[todo], d)]] = True
F = m.face_adjacency
for _ in range(8): k = seen[F[:, 0]] | seen[F[:, 1]]; seen[F[k].ravel()] = True
near = (m.triangles_center[:, 1] < -3) & (m.triangles_center[:, 2] < 17) & (m.triangles_center[:, 2] > END - 0.5); m.update_faces(seen | near); m.remove_unreferenced_vertices(); m = max(m.split(only_watertight=False), key=lambda q: len(q.faces))
def lap(m): e = m.edges_unique; n = len(m.vertices); i = np.r_[e[:, 0], e[:, 1]]; j = np.r_[e[:, 1], e[:, 0]]; A = coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr(); return diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
L = lap(m); N = gr(m.vertices); N /= np.linalg.norm(N, axis=1)[:, None]; e = m.edges_unique; n = len(m.vertices); dv = m.vertices[e[:, 0]] - m.vertices[e[:, 1]]; dn = N[e[:, 0]] - N[e[:, 1]]; k = (dv * dn).sum(1) / np.maximum(1e-9, (dv * dv).sum(1)); H = np.bincount(np.r_[e[:, 0], e[:, 1]], np.r_[k, k], n) / np.maximum(1, np.bincount(np.r_[e[:, 0], e[:, 1]], minlength=n))
for _ in range(8): H = 0.4 * H + 0.6 * (L @ H)
V, T = fast_simplification.simplify(m.vertices.astype(np.float32), m.faces.astype(np.int32), target_count=int(os.environ.get('OTOS_TRIS', 17000)), agg=8); V = V.astype(float); T = T.astype(np.int64)
size = lambda p: 0.75 + 0.38 * np.sqrt(np.maximum(np.abs(p[:, 0]) - 6.2, 0) ** 2 + (p[:, 1] - A0) ** 2 + np.maximum(p[:, 2] - END, 0) ** 2)      # the edge of the slit is stretched wide as the tip goes through, so it gets short edges
for _ in range(5):
    E = np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1); U, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.reshape(3, -1).T; mid = (V[U[:, 0]] + V[U[:, 1]]) / 2; cut = np.linalg.norm(V[U[:, 0]] - V[U[:, 1]], axis=1) > size(mid)
    if not cut.any(): break
    new = np.full(len(U), -1); new[cut] = len(V) + np.arange(cut.sum()); V = np.r_[V, mid[cut]]; R = []
    for t, w in zip(T, new[inv]):
        s = w >= 0; c3 = s.sum()
        if c3 == 0: R.append(t)
        elif c3 == 3: R += [[t[0], w[0], w[2]], [w[0], t[1], w[1]], [w[2], w[1], t[2]], [w[0], w[1], w[2]]]
        elif c3 == 1: j = int(np.argmax(s)); a, b, c0 = t[j], t[(j + 1) % 3], t[(j + 2) % 3]; R += [[a, w[j], c0], [w[j], b, c0]]
        else: j = int(np.argmin(s)); a, b, c0 = t[j], t[(j + 1) % 3], t[(j + 2) % 3]; p, r = w[(j + 1) % 3], w[(j + 2) % 3]; R += [[a, b, p], [a, p, r], [r, p, c0]]
    T = np.array(R, np.int64)
q = trimesh.Trimesh(V, T, process=False); eb = q.edges_sorted[trimesh.grouping.group_rows(q.edges_sorted, require_count=1)]; bd = np.zeros(len(V), bool); bd[eb.ravel()] = True
inn = bd & (np.abs(V[:, 0]) < 10) & (np.abs(V[:, 1] - A0) < 4) & (V[:, 2] < -8); top = bd & (V[:, 2] > TOP - 1.5); print('points', len(V), 'triangles', len(T), 'slit edge', inn.sum(), V[inn].min(0).round(1), V[inn].max(0).round(1), 'top edge', top.sum())
_, fi, _ = igl.point_mesh_squared_distance(V, np.asarray(m.vertices), np.asarray(m.faces, np.int64)); cur = H[np.asarray(m.faces)[fi]].mean(1); nr = gr(V); nr /= np.linalg.norm(nr, axis=1)[:, None]
K = 128; u = (np.arange(K) + 0.5) / K; w = 2 * np.pi * ((np.arange(K) * 0.61803398875) % 1); t1 = np.cross(nr, np.where(np.abs(nr[:, [2]]) < 0.8, [[0, 0, 1.0]], [[1.0, 0, 0]])); t1 /= np.linalg.norm(t1, axis=1)[:, None]; t2 = np.cross(nr, t1); occ = np.zeros(len(V))
for a, b in zip(u, w): lc, ri, _ = m.ray.intersects_location(V + nr * 0.08, np.sqrt(a) * np.cos(b) * t1 + np.sqrt(a) * np.sin(b) * t2 + np.sqrt(1 - a) * nr, multiple_hits=False); occ[ri] += np.exp(-np.linalg.norm(lc - V[ri], axis=1) / 7)
ao = np.clip((1 - occ / K - 0.10) / 0.62, 0, 1); x, a, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; o = x - form.edge(a); wd = 1.3 + 3.4 * ss(-6.2, -1.5, a); cord = ss(wd, wd - 1.1, o) * ss(-3.0, -1.7, z) * ss(1.5, 0.8, z) * ss(-6.2, -3.4, a) * ss(10.4, 9.7, a)
from scipy.spatial import cKDTree
hb = np.exp(-(cKDTree(V[inn]).query(V)[0] / 2.2) ** 2); hb[inn] = 1; P = V - [0, A0, 0]
th = np.arctan2(P[top, 0], P[top, 1]) % (2 * np.pi); r = np.hypot(P[top, 0], P[top, 1]); s = np.argsort(th); rim = np.interp(np.arange(128) / 128 * 2 * np.pi, np.r_[th[s] - 2 * np.pi, th[s], th[s] + 2 * np.pi], np.r_[r[s], r[s], r[s]]); print('rim mm', rim[::16].round(1))
with open(sys.argv[1], 'wb') as fo:
    fo.write(b'THR1' + struct.pack('<HH', len(V), len(T)) + rim.astype('<f4').tobytes() + (P * 500).round().astype('<i2').tobytes() + (np.clip(np.stack([ao, 0.5 + 0.5 * np.tanh(cur * 1.2), cord, hb], 1), 0, 1) * 255).round().astype(np.uint8).tobytes() + T.astype('<u2').tobytes())
print(os.path.getsize(sys.argv[1]), 'bytes', P.min(0).round(1), P.max(0).round(1))
