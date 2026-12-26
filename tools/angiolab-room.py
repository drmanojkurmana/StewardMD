#!/usr/bin/env python3
"""The cath lab room of AngioLAB: C-arm, stand, table and a patient under a sterile drape, in place of the lab's boxes and capsules.
   python3 tools/angiolab-room.py <person.json>      person.json: window.R of tools/angiolab-room-person.html (the shared patient lying, mm)
Writes kardia/angiolab/kardia-room.bin.gz, read by kardia/angiolab/kardia-tissue.js. Frame of the lab: mm, x patient's left, y to the head,
z to the ceiling, the heart at 0. Every part is written in the frame of the group of the lab it hangs on, so the lab goes on moving it:
root (stands still), bed (table and patient), prop (turns LAO and RAO), orb (tilts CRA and CAU), car (telescope, z -0.5 to 0.5, stretched by the lab), det, tube."""
import gzip, json, struct, sys, numpy as np, trimesh
from scipy.ndimage import gaussian_filter, grey_dilation
from scipy.spatial import cKDTree
from trimesh.ray.ray_pyembree import RayMeshIntersector
OUT = 'kardia/angiolab/kardia-room.bin.gz'; P = []; N = 40
def add(group, mat, V, F, uv=None, name=''): P.append(dict(g=group, m=mat, V=np.asarray(V, float), F=np.asarray(F, int), uv=uv, n=name or mat))
def ring(a, b, n, k=N): t = np.linspace(0, 2 * np.pi, k, endpoint=False); c, s = np.cos(t), np.sin(t); return np.c_[a * np.sign(c) * np.abs(c) ** (2 / n), b * np.sign(s) * np.abs(s) ** (2 / n)]
def skin(R, close=True):
    """Rings of equal length joined into a surface; the ends closed."""
    m, k = len(R), len(R[0]); V = np.vstack(R); i = np.arange(m - 1)[:, None] * k; j = np.arange(k); a, b = i + j, i + (j + 1) % k; F = np.vstack([np.stack([a, b, a + k], -1).reshape(-1, 3), np.stack([b, b + k, a + k], -1).reshape(-1, 3)])
    if close: n = len(V); V = np.vstack([V, R[0].mean(0), R[-1].mean(0)]); q = (m - 1) * k; F = np.vstack([F, np.c_[(j + 1) % k, j, np.full(k, n)], np.c_[q + j, q + (j + 1) % k, np.full(k, n + 1)]])
    return V, F
def loft(sec, axis='z', n=5):
    """sec: (place along the axis, middle u, middle v, half u, half v[, squareness]). The ends are rounded off by their own sections."""
    ix = {'z': (0, 1, 2), 'y': (0, 2, 1), 'x': (1, 2, 0)}[axis]; R = []
    for s in sec: r = ring(s[3], s[4], s[5] if len(s) > 5 else n); q = np.zeros((len(r), 3)); q[:, ix[0]] = r[:, 0] + s[1]; q[:, ix[1]] = r[:, 1] + s[2]; q[:, ix[2]] = s[0]; R.append(q)
    V, F = skin(R); return V, (F if axis != 'y' else F[:, ::-1])
def soft(lo, hi, u, v, a, b, r, n=7, axis='z', a2=None, b2=None):
    """A block with rounded edges, tapering to a2, b2."""
    a2, b2 = a2 or a, b2 or b; S = []
    for k in np.linspace(0, np.pi / 2, 6): S.append((lo + r * (1 - np.sin(k)), u, v, a - r * (1 - np.cos(k)), b - r * (1 - np.cos(k)), n))
    S = [(s[0], u, v, a - (a - s[3]), b - (b - s[4]), n) for s in S][::-1]; S = sorted(S, key=lambda s: s[0]); T = [(hi - (s[0] - lo), u, v, a2 - (a - s[3]), b2 - (b - s[4]), n) for s in S][::-1]
    S = [(s[0], u, v, a - r * (1 - np.sqrt(max(0, 1 - ((lo + r - s[0]) / r) ** 2))), b - r * (1 - np.sqrt(max(0, 1 - ((lo + r - s[0]) / r) ** 2))), n) for s in S]; T = [(t[0], u, v, a2 - r * (1 - np.sqrt(max(0, 1 - ((t[0] - (hi - r)) / r) ** 2))), b2 - r * (1 - np.sqrt(max(0, 1 - ((t[0] - (hi - r)) / r) ** 2))), n) for t in T]; return loft(S + T, axis)
def pipe(pts, r, k=14):
    pts = np.array(pts, float); t = np.gradient(pts, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; u = np.cross(t[0], [0.3, 0.2, 0.9]); u /= np.linalg.norm(u); R = []
    for p, d in zip(pts, t): u = u - d * u.dot(d); u /= np.linalg.norm(u); w = np.cross(d, u); a = np.linspace(0, 2 * np.pi, k, endpoint=False); R.append(p + r * (np.outer(np.cos(a), u) + np.outer(np.sin(a), w)))
    return skin(R)
# --- the C: a rounded beam round the isocentre, a dark rail on each cheek ---
def arc(rm, hr, hx, x0, a0, a1, n, m=64, cap=0.03, k=28):
    R = []
    for t in np.r_[a0 + cap * (1 - np.cos(np.linspace(0, np.pi / 2, 7))), np.linspace(a0 + cap, a1 - cap, m)[1:-1], a1 - cap * (1 - np.cos(np.linspace(np.pi / 2, 0, 7)))]: e = min(1, min(t - a0, a1 - t) / cap); q = np.sqrt(max(0, 1 - (1 - e) ** 2)); r = ring(hr * (0.35 + 0.65 * q), hx * (0.35 + 0.65 * q), n, k); rr = rm + r[:, 0]; R.append(np.c_[x0 + r[:, 1], rr * np.sin(t), rr * np.cos(t)])
    return skin(R)
A0, A1 = 0.10, np.pi - 0.08; add('orb', 'enamel', *arc(998, 48, 78, 0, A0, A1, 4.5), name='C')
for s in (-1, 1): add('orb', 'dark', *arc(998, 17, 3.5, s * 76.5, A0 + 0.05, A1 - 0.05, 3, 48, 0.03, 12), name="rail")
add('orb', 'enamel', *soft(884, 992, 0, 34, 80, 96, 34, 5), name='head'); add('orb', 'enamel', *soft(-986, -890, 0, 26, 80, 84, 34, 5), name='foot')
add('car', 'steel', *loft([(-0.5, 0, 0, 50, 50, 4), (0, 0, 0, 50, 50, 4), (0.5, 0, 0, 50, 50, 4)]), name='telescope')
add('det', 'housing', *soft(10, 124, 0, 0, 190, 190, 30, 9, a2=182, b2=182), name='housing'); add('det', 'rubber', *soft(-3, 20, 0, 0, 194, 194, 10, 9), name='bumper'); add('det', 'glass', *soft(-6, -1, 0, 0, 150, 150, 2, 30), name='panel'); add('det', 'dark', *soft(118, 150, 0, 0, 84, 84, 12, 4), name='neck')
add('tube', 'enamel', *loft([(-205, 0, -70, 60, 60, 2), (-203, 0, -70, 92, 92, 2), (-192, 0, -70, 112, 112, 2.1), (-170, 0, -70, 121, 121, 2.2), (0, 0, -70, 124, 124, 2.3), (170, 0, -70, 121, 121, 2.2), (192, 0, -70, 112, 112, 2.1), (203, 0, -70, 92, 92, 2), (205, 0, -70, 60, 60, 2)], 'x'), name='tube'); add('tube', 'dark', *soft(20, 172, 0, 0, 112, 112, 16, 6, a2=92, b2=92), name='collimator'); add('tube', 'glass', *soft(170, 175, 0, 0, 56, 56, 2, 12), name='port')
for s in (-1, 1): add('tube', 'rubber', *pipe([(s * 196, 10, -90), (s * 226, 24, -120), (s * 232, 60, -160), (s * 190, 120, -196), (s * 110, 170, -206), (s * 50, 200, -196)], 13), name='cable')
# --- what holds it ---
add('prop', 'enamel', *soft(880, 1092, 0, 0, 132, 214, 46, 5, 'y'), name='sleeve'); add('prop', 'dark', *soft(1080, 1104, 0, 0, 128, 128, 8, 2, 'y'), name='collar'); add('prop', 'lamp', *soft(1100, 1107, 0, 0, 137, 137, 3, 2, 'y'), name='lamp')
add('root', 'enamel', *soft(1106, 1330, 0, 0, 176, 176, 34, 2.2, 'y', 186, 186), name='bearing')
add('root', 'enamel', *loft([(-1012, 0, 1520, 214, 246, 5), (-990, 0, 1520, 216, 248, 5), (-820, 0, 1518, 190, 216, 4.5), (-420, 0, 1512, 168, 190, 4), (-190, 0, 1500, 176, 205, 4), (0, 0, 1478, 186, 226, 4), (110, 0, 1466, 184, 226, 4), (165, 0, 1462, 166, 206, 4), (196, 0, 1460, 120, 160, 3.6), (206, 0, 1460, 60, 90, 3)]), name='column'); add('root', 'dark', *soft(-1062, -1008, 0, 1515, 390, 455, 26, 7), name='plinth'); add('root', 'steel', *soft(-640, -300, 0, 1712, 92, 8, 4, 8), name='plate')
# --- table and bed ---
def board(z, half, w, head, y0, y1, n=6): Y = np.r_[y1 + 14 * (1 - np.cos(np.linspace(0, np.pi / 2, 5))), np.linspace(y1 + 20, y0 - 20, 40), y0 - 14 * (1 - np.cos(np.linspace(np.pi / 2, 0, 5)))]; return loft([(y, 0, z, (w - (w - head) * np.clip((y - 250) / 190, 0, 1) ** 2 * (3 - 2 * np.clip((y - 250) / 190, 0, 1))) - 14 * (1 - min(1, min(y - y1, y0 - y) / 14 + 0.05)), half * (0.55 + 0.45 * min(1, min(y - y1, y0 - y) / 14 + 0.05)), n) for y in Y], 'y')
add('bed', 'carbon', *board(-212, 12, 236, 150, 556, -1780), name='top'); add('bed', 'pad', *board(-176, 25, 226, 142, 540, -1766, 4.5), name='mattress'); add('bed', 'linen', *loft([(y, 0, -142 + 0, 128 * q, 24 * q, 3) for y, q in ((262, .35), (268, .75), (284, .95), (320, 1), (380, 1), (420, .95), (438, .75), (445, .35))], 'y'), name='pillow')
add('bed', 'enamel', *soft(-1046, -250, 0, -1330, 150, 210, 26, 5, a2=124, b2=250), name='pedestal'); add('bed', 'dark', *soft(-1064, -1024, 0, -1350, 262, 452, 20, 7), name='foot'); add('bed', 'enamel', *soft(-268, -222, 0, -1190, 158, 520, 18, 7), name='carriage')
for s in (-1, 1): add('bed', 'steel', *pipe([(s * 226, y, -232) for y in np.linspace(-340, -1700, 12)], 7), name='rail')
add('bed', 'dark', *soft(-262, -196, 262, -1590, 26, 96, 12, 6), name='console'); add('bed', 'steel', *pipe([(262, -1620, -200), (296, -1620, -150), (296, -1620, -100)], 7), name='lever')
# --- the patient ---
R = json.load(open(sys.argv[1]))['out']; B = next(o for o in R if o['name'].startswith('body')); SH = np.array([0, -385.0, -148.0]); V = np.array(B['p']).reshape(-1, 3) + SH; F = np.array(B['i']).reshape(-1, 3); UV = np.array(B['uv']).reshape(-1, 2); k_ = np.clip((np.abs(V[:, 0]) - 165) / 30, 0, 1); V[:, 0] -= np.sign(V[:, 0]) * k_ * k_ * (3 - 2 * k_) * np.clip(78 - V[:, 1], 0, 520) * 0.17; W = trimesh.Trimesh(V, F, process=False)          # the arms tucked in, off the edge of the table
hemy = -150.0; body = RayMeshIntersector(W); gx, gy = np.arange(-300, 301, 6.0), np.arange(-1420, -80, 6.0); GX, GY = np.meshgrid(gx, gy, indexing='ij'); O = np.c_[GX.ravel(), GY.ravel(), np.full(GX.size, 600.0)]; loc, ri, _ = body.intersects_location(O, np.tile([0, 0, -1.0], (len(O), 1)), multiple_hits=False); H = np.full(GX.size, -151.0); H[ri] = np.maximum(H[ri], loc[:, 2]); H = H.reshape(GX.shape); H = grey_dilation(H, size=(7, 7)); H = np.maximum(gaussian_filter(H, (5, 7)), gaussian_filter(H, 2.0) - 2) + 7
from scipy.interpolate import RegularGridInterpolator
hz = RegularGridInterpolator((gx, gy), H, bounds_error=False, fill_value=-146.0); Y = np.linspace(hemy, -1400, 116); X = np.linspace(-241, 241, 66); rng = np.random.default_rng(4); w = [(rng.uniform(0.004, 0.018), rng.uniform(0, 6.3), rng.uniform(0.3, 1)) for _ in range(9)]; fold = lambda y, s: sum(a * np.sin(f * y * (1 + 0.07 * s) + p + 1.3 * s) for f, p, a in w) / 3
rows = []
for y in Y:
    top = np.c_[X, np.full(len(X), y), hz(np.c_[X, np.full(len(X), y)]) + 2.2 * np.sin(X * 0.045 + y * 0.013) * np.clip((-y - 200) / 300, 0, 1)]; e = 1 - np.clip((np.abs(X) - 217) / 24, 0, 1) ** 2; top[:, 2] = np.where(np.abs(X) > 217, np.minimum(top[:, 2], -146) - (1 - np.sqrt(np.clip(e, 0, 1))) * 24, top[:, 2]); d = np.linspace(0, 1, 11)[1:]; L = 250 + 26 * fold(y, 3); sides = []
    for s in (-1, 1): a = d * L; sides.append(np.c_[s * (243 + 10 * np.sqrt(d) + (4 + 22 * d) * fold(y, s)), y + 6 * d * fold(y + 90, s), -170 - a])
    rows.append(np.vstack([sides[0][::-1], top, sides[1]]))
G = np.stack(rows); hem = G[0].copy(); G = np.concatenate([[hem + [0, 3, -9]], [hem + [0, 8, -4]], [hem + [0, 7, 3]], G]); m, k = G.shape[:2]; i, j = np.meshgrid(np.arange(m - 1), np.arange(k - 1), indexing='ij'); a = (i * k + j).ravel(); add('bed', 'drape', G.reshape(-1, 3), np.vstack([np.c_[a, a + k, a + 1], np.c_[a + 1, a + k, a + k + 1]]), name='drape')
# a cap instead of hair
side = 0.894 * (V[:, 1] + 385 - 757) - 0.447 * (V[:, 2] + 148 - 228); NV = np.array(W.vertex_normals); cap = (side[F] > 0).all(1); u, q = np.unique(np.round(V[F[cap].ravel()], 2), axis=0, return_inverse=True); cF = q.reshape(-1, 3); cF = cF[(cF[:, 0] != cF[:, 1]) & (cF[:, 1] != cF[:, 2]) & (cF[:, 0] != cF[:, 2])]; cN = np.array(trimesh.Trimesh(u, cF, process=False).vertex_normals); L_ = trimesh.graph.connected_components(cF[:, :2], min_len=3); keep = max(L_, key=len); cF = cF[np.isin(cF, keep).all(1)]; e = trimesh.Trimesh(u, cF, process=False).edges_unique
c = u + cN * 5
for _ in range(14): s_ = np.zeros_like(c); d_ = np.zeros(len(c)); np.add.at(s_, e[:, 0], c[e[:, 1]]); np.add.at(s_, e[:, 1], c[e[:, 0]]); np.add.at(d_, e.ravel(), 1); ok = d_ > 0; c[ok] = 0.5 * c[ok] + 0.5 * s_[ok] / d_[ok, None]
cs = 0.894 * (u[:, 1] + 385 - 757) - 0.447 * (u[:, 2] + 148 - 228); c = c + cN * (6 + 11 * np.clip(cs / 40, 0, 1) + 2.4 * np.sin(u[:, 0] * 0.13 + u[:, 2] * 0.05) * np.sin(u[:, 1] * 0.11))[:, None]; us, qq = np.unique(cF, return_inverse=True); add('bed', 'cap', c[us], qq.reshape(-1, 3), name='cap')
show = (V[F][:, :, 1] > hemy - 40).any(1) & ~(side[F] > 14).all(1); us, q = np.unique(F[show], return_inverse=True); add('bed', 'skin', V[us], q.reshape(-1, 3), UV[us], name='patient')
# --- floor: the light under the stand and the table ---
fx = np.linspace(-1900, 1900, 48); fy = np.linspace(-2500, 2500, 62); X_, Y_ = np.meshgrid(fx, fy, indexing='ij'); fv = np.c_[X_.ravel(), Y_.ravel(), np.full(X_.size, -1064.0)]; i, j = np.meshgrid(np.arange(47), np.arange(61), indexing='ij'); a = (i * 62 + j).ravel(); add("root", "floor", fv, np.vstack([np.c_[a, a + 62, a + 1], np.c_[a + 1, a + 62, a + 63]]), name="floor")
# --- light, baked: what stands still shades what stands still; the moving parts shade themselves ---
def shade(q, R, far, rays=64):
    V, F = q['V'], q['F']; N_ = np.array(trimesh.Trimesh(V, F, process=False).vertex_normals); i = np.arange(rays) + 0.5; ct, st, th = np.sqrt(1 - i / rays), np.sqrt(i / rays), 2 * np.pi * i * (1 + 5 ** 0.5) / 2; a = np.where(np.abs(N_[:, :1]) > 0.8, [[0, 1.0, 0]], [[1.0, 0, 0]]); X = np.cross(N_, a); X /= np.linalg.norm(X, axis=1)[:, None] + 1e-9; Y = np.cross(N_, X); s = np.zeros(len(V))
    for k in range(rays): d = X * np.cos(th[k]) * st[k] + Y * np.sin(th[k]) * st[k] + N_ * ct[k]; O = V + N_ * 1.2 + d * 0.4; loc, ri, _ = R.intersects_location(O, d, multiple_hits=False); h = np.zeros(len(V)); h[ri] = np.exp(-np.linalg.norm(loc - O[ri], axis=1) / far * 2.2); s += h
    return 1 - s / rays
def cast(gs): o, A, B_ = 0, [], []; [(A.append(q['V']), B_.append(q['F'] + sum(len(x) for x in A[:-1]))) for q in P if q['g'] in gs and q['n'] != 'floor']; return RayMeshIntersector(trimesh.Trimesh(np.vstack(A), np.vstack(B_), process=False))
for gs, far in ((('root', 'bed'), 520), (('prop',), 260), (('orb',), 260), (('car',), 100), (('det',), 160), (('tube',), 200)):
    R_ = cast(gs)
    for q in P:
        if q['g'] in gs: q['ao'] = np.ones(len(q['V'])) if q['g'] == 'car' else shade(q, R_, 900 if q['n'] == 'floor' else far, 96 if q['n'] == 'floor' else 64)
H_ = []; out = bytearray()
def put(a): o = len(out); out.extend(a.tobytes()); out.extend(b'\0' * (-len(out) % 4)); return o
for q in P:
    k = 1 if q['g'] == 'car' else 0.1; H_.append([q['n'], q['g'], q['m'], len(q['V']), q['F'].size, k if q['g'] != 'car' else 0.01, put(np.round(q['V'] / (0.01 if q['g'] == 'car' else 0.1)).astype('<i2')), put(q['F'].astype('<u2').ravel()), put(np.clip(np.round(q['ao'] * 255), 0, 255).astype('u1')), put(np.clip(np.round(q['uv'] * 65535), 0, 65535).astype('<u2')) if q['uv'] is not None else -1])
h = json.dumps(H_, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4); open(OUT, 'wb').write(gzip.compress(struct.pack('<I', len(h)) + h + bytes(out), 9, mtime=0)); import os; print('parts', len(P), 'triangles', sum(len(q['F']) for q in P), 'bytes', os.path.getsize(OUT)); print([(q['n'], len(q['V'])) for q in P if len(q['V']) > 3000])
