#!/usr/bin/env python3
"""Neûron 3D brain, step 3: the cut faces (the axial slab, midbrain, pons, medulla and cord). Each is a real slice through the parts of
tools/neuron-brain.py, painted like a fresh specimen; tracts the atlas does not model are placed from standard anatomy. Dev only.
  python3 tools/neuron-cuts.py <work> neuron/brain        writes cut-<level>.webp and cuts.json (where each lies, and the places a learner can tap)
Pictures: right = the patient's left, up = the front, as on a scan. Places are written for the patient's left and mirrored in the view."""
import importlib, json, os, sys
import numpy as np, trimesh
from PIL import Image
from scipy import ndimage as nd
from skimage.draw import polygon2mask
from skimage.measure import approximate_polygon, find_contours
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); B = importlib.import_module('neuron-brain'); N, C, ss = B.N, B.C, B.ss
OUT = sys.argv[2]; rng = np.random.default_rng(7); CUTS = {}
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.0
class Slab:
    def __init__(s, y, box, px): s.y, s.box, s.px = y, box, px; x0, x1, z0, z1 = box; s.w, s.hh = int((x1 - x0) * px), int((z1 - z0) * px); s.X, s.Z = np.meshgrid(x0 + (np.arange(s.w) + 0.5) / px, z1 - (np.arange(s.hh) + 0.5) / px); s.rgb = np.zeros((s.hh, s.w, 3)); s.al = np.zeros((s.hh, s.w))
    def solid(s, *names, both=True):         # signed distance in the plane to the section of these parts, below 0 inside
        m = np.zeros((s.hh, s.w), bool)
        for n in names:
            for q in ([n + 'l', n + 'r'] if both else [n]):
                if q not in N.j: print('no', q); continue
                sec = N(q).section(plane_origin=[0, s.y, 0], plane_normal=[0, 1, 0])
                if sec is None: continue
                for loop in sec.discrete: p = np.stack([(s.box[3] - loop[:, 2]) * s.px, (loop[:, 0] - s.box[0]) * s.px], 1); m ^= polygon2mask(m.shape, p)
        return s.sd(m, 0.9)
    def sd(s, m, sm=0.0): d = (nd.distance_transform_edt(~m) - nd.distance_transform_edt(m)) / s.px; return nd.gaussian_filter(d, sm * s.px * 0.25) if sm else d
    def field(s, F, side=1): return F(np.stack([np.abs(s.X) if side else s.X, np.full(s.X.shape, s.y), s.Z], -1))
    def noise(s, mm, ax=None, seed=0): r = np.random.default_rng(seed).normal(size=s.X.shape); g = nd.gaussian_filter(r, [mm * s.px * (ax[1] if ax else 1), mm * s.px * (ax[0] if ax else 1)]); return g / (g.std() + 1e-9)
    def grain(s, seed=0): return 0.5 * s.noise(0.35 * s.k, seed=seed) + 0.35 * s.noise(1.1 * s.k, seed=seed + 1) + 0.35 * s.noise(4 * s.k, seed=seed + 2)
    k = 1.0
    def lay(s, d, col, soft=0.25, a=1.0, tex=0.02, seed=0):      # paint where d < 0, with a soft edge (mm)
        w = ss(soft, -soft, d) * a; c = hexc(col) if isinstance(col, str) else col; c = c * (1 + tex * s.grain(seed))[..., None]; s.rgb = s.rgb * (1 - w[..., None]) + np.clip(c, 0, 1) * w[..., None]
    def line(s, P, width, col, a=0.8, soft=0.12, n=80, both=True): p = B.path(np.c_[np.array(P, float), np.zeros(len(P))], n)[:, :2]; m = np.full(s.X.shape, 1e9); x = np.abs(s.X) if both else s.X; [np.minimum(m, np.hypot(x - q[0], s.Z - q[1]), out=m) for q in p]; s.lay(m - width / 2, col, soft, a); return m - width / 2
    def ell(s, x, z, rx, rz, rot=0): X = np.abs(s.X) - x; Z = s.Z - z; c, q = np.cos(np.radians(rot)), np.sin(np.radians(rot)); u, v = (X * c + Z * q) / rx, (-X * q + Z * c) / rz; r = np.hypot(u, v) + 1e-9; return (r - 1) * np.minimum(rx, rz)
    def dots(s, n, r, col, inside, seed, a=0.55):                 # the little vessels every fresh cut shows
        g = np.random.default_rng(seed); ok = np.argwhere(inside); 
        for i in g.integers(0, len(ok), n): y, x = ok[i]; R = r * g.uniform(0.5, 1.4) * s.px; k = int(R * 2 + 2); a0, a1, b0, b1 = max(0, y - k), min(s.hh, y + k + 1), max(0, x - k), min(s.w, x + k + 1); yy, xx = np.mgrid[a0:a1, b0:b1]; w = np.exp(-((yy - y) ** 2 + (xx - x) ** 2) / (0.5 * R * R))[..., None] * a * g.uniform(0.4, 1); s.rgb[a0:a1, b0:b1] = s.rgb[a0:a1, b0:b1] * (1 - w) + hexc(col) * w
    def save(s, name, out, zones, extra=None, edge=0.5):
        s.al = ss(0.02 * s.k + 0.5 / s.px, -0.5 / s.px, out); rim = np.exp(-((out + 0.10 * s.k) / (0.30 * s.k)) ** 2); s.rgb = s.rgb * (1 - 0.42 * edge * rim[..., None]) + hexc('#7c2f2b') * 0.42 * edge * rim[..., None]
        # colour runs a little past the edge, so no dark fringe shows where the picture is thinned out
        i = nd.distance_transform_edt(s.al < 0.98, return_distances=False, return_indices=True); s.rgb = s.rgb[i[0], i[1]]
        Image.fromarray((np.clip(np.dstack([s.rgb, s.al]), 0, 1) * 255).round().astype(np.uint8)).save(f'{OUT}/cut-{name}.webp', quality=88, method=6); Z = {}
        for k, m in zones.items():
            P = []
            m = (nd.gaussian_filter(m.astype(float), 1.0 * s.k * s.px) > 0.5) & (out < 0)                   # no square corners
            for c in find_contours(np.pad(nd.gaussian_filter(m.astype(float), 0.25 * s.k * s.px), 1), 0.5):
                c = approximate_polygon(c - 1, 0.10 * s.k * s.px); a = abs(np.sum(c[:-1, 0] * c[1:, 1] - c[1:, 0] * c[:-1, 1])) / 2 / s.px ** 2
                if a > 0.4 * s.k * s.k: P.append([[round(float(s.box[0] + q[1] / s.px), 2), round(float(s.box[3] - q[0] / s.px), 2)] for q in c])
            Z[k] = P; print(name, k, 'polygons', len(P), 'points', sum(map(len, P)))
        CUTS[name] = dict(y=s.y, rect=list(s.box), zones=Z, **(extra or {})); print(name, s.rgb.shape, os.path.getsize(f'{OUT}/cut-{name}.webp'))
WM, WM2, GM, NUC, CSF = '#f0dfca', '#e6cfb6', '#c1907f', '#bd8d7e', '#2a100f'

def deep():
    s = Slab(16.0, (-72, 72, -96, 92), 7.4); w = s.field(B.white); out = w - B.THICK; cc = s.solid('Corpus_callosum', both=False); ven = s.solid('Lateral_ventricle'); v3 = s.solid('Third_ventricle', both=False); th = s.solid('Thalamus'); pu = s.solid('Putamen'); gp = s.solid('Globus_pallidus'); ca = s.solid('Caudate_nucleus'); len_ = np.minimum(pu, gp); fx = s.solid('Fornix')
    ring = nd.binary_closing((np.minimum(np.minimum(out, cc), np.minimum(th, ca)) < 0) | (np.abs(s.X) < 1.2) & (s.Z > -40) & (s.Z < 40), iterations=18); whole = nd.binary_fill_holes(ring); lab, n = nd.label(whole & (out > 0)); size = nd.sum(whole, lab, range(1, n + 1)); core = (np.isin(lab, 1 + np.flatnonzero(size > 90 * s.px ** 2)) & (s.Z > -44) & (s.Z < 52)) | (np.minimum(cc, np.minimum(th, ca)) < 0); dc = s.sd(core, 0.6)
    out = np.minimum(out, dc); s.lay(out - 1, GM, tex=0.045, seed=1); s.lay(B.smooth_union(w + 0.1, dc - 4.0, 2.4), WM, 0.55, tex=0.022, seed=4); s.lay(cc, '#f4e6d3', 0.4, seed=5)
    s.rgb *= (1 - 0.05 * np.exp(-((w - 1.3) / 0.35) ** 2))[..., None]                                       # the faint line in the cortex
    s.lay(s.noise(0.5, (1, 5), 3) * 0.6 + 1.9 + 9 * (w > -2), WM2, 0.8, 0.35)
    s.lay(th, '#cba08d', 0.6, tex=0.04, seed=6); s.lay(np.abs(s.ell(9.5, 0, 4.2, 11, -16)) - 0.25, WM, 0.4, 0.55); s.lay(pu, '#b27d70', 0.4, tex=0.05, seed=7); s.lay(gp, '#d3ab97', 0.4, tex=0.035, seed=8); s.lay(np.abs(gp) - 0.22, WM, 0.25, 0.75); s.lay(ca, '#b27d70', 0.4, tex=0.05, seed=9)
    br = np.maximum(np.maximum(ca, len_) - 5.2, 0.55 * np.sin(s.Z * 2.4 + 0.5 * s.X) + 0.2); s.lay(np.maximum(br, -np.minimum(ca, len_)), '#b98876', 0.4, 0.5)                    # grey bridges across the front of the capsule
    s.lay(fx, '#f3e4d0', 0.3); s.lay(ven, CSF, 0.25, tex=0.08, seed=11); s.lay(v3, CSF, 0.25); s.lay(np.abs(ven) - 0.3, '#d9a493', 0.3, 0.5)
    ch = np.maximum(ven + 0.6, 0.7 - s.noise(0.7, seed=12)); s.lay(np.maximum(ch, s.Z + 12), '#8e2f2c', 0.3, 0.8, tex=0.1)                                                       # choroid plexus in the back of the ventricle
    s.lay(np.maximum(np.abs(s.X) - 0.6, np.maximum(np.maximum(-cc + 0.2, s.Z - 30), 14 - s.Z)), '#e9cdb8', 0.2, 0.9); s.lay(np.maximum(np.abs(np.minimum(pu, gp) - 2.0) - 0.45, 24 - np.abs(s.X)), '#b98474', 0.3, 0.75); s.dots(420, 0.16, '#8c2320', np.minimum(w, dc) < -1.5, 13)
    tc = np.minimum(th, ca); caps = (len_ > 0.1) & (tc > 0.1) & (np.minimum(w, dc) < -0.5) & (len_ < 9.5) & (tc < 9.5) & (len_ + tc < 13) & (np.abs(s.X) < 27) & (s.Z > -16) & (s.Z < 33) & (cc > 1) & (ven > 0.6)
    lab, n = nd.label(nd.binary_opening(caps & (s.X > 0), iterations=4)); caps = lab == 1 + np.argmax([(lab == i + 1).sum() for i in range(n)]); s.save('deep', out, {'capsule': caps, 'thalamus': (th < 0) & (s.X > 0)}, edge=0.8); return s
def midbrain():
    s = Slab(-1.6, (-24, 24, -16, 22), 24); s.k = 0.30; pd = s.solid('Base_of_peduncle'); mb = s.solid('Midbrain'); co = np.minimum(s.solid('Superior_colliculus'), s.solid('Inferior_colliculus')); aq = s.solid('Aqueduct_of_midbrain', both=False); rn = s.solid('Red_nucleus')
    st = s.field(B.cached('stem', None), 0); out = np.minimum(np.minimum(np.minimum(pd, mb), co), st); s.lay(out - 0.5, '#e2c3ad', tex=0.03, seed=1); s.lay(pd, '#f1e1cd', 0.25, tex=0.025, seed=2)
    X = np.abs(s.X); s.lay(np.maximum(pd + 0.3, 0.7 - s.noise(0.25, (0.8, 2.2), 3)), '#d8bda4', 0.3, 0.5)
    zb = pd.copy(); sn = np.maximum(np.maximum(zb - 2.7, -zb + 0.1), np.maximum(out + 0.7, np.maximum(2.6 - X, X - 17.5))); s.lay(sn, '#3a2a26', 0.35, 0.93, tex=0.16, seed=4); s.lay(np.maximum(sn, 1.1 - s.noise(0.16, seed=5)), '#0f0b0b', 0.2, 0.7)       # substantia nigra, black with pigment
    s.lay(rn, '#c97f68', 0.3, tex=0.05, seed=6); s.lay(np.abs(rn) - 0.18, '#f2e0cc', 0.2, 0.7); ax, az = 0.0, s.Z[aq < 0].mean(); r = np.hypot(s.X, (s.Z - az) * 0.92); s.lay(r - 4.3, '#c89a87', 0.5, 0.95, tex=0.04, seed=7); s.lay(np.maximum(co + 0.5, -(r - 5)), '#cfa591', 0.5, 0.8, tex=0.04, seed=8); s.lay(np.abs(co + 1.5) - 0.25, '#f0dfca', 0.25, 0.5)
    ml = s.line([(5.5, az + 9.6), (9.5, az + 7.0), (12.2, az + 2.2)], 1.7, '#f3e5d2', 0.85, 0.3); s.line([(1.0, az + 5.6), (1.2, az + 4.4)], 1.0, '#f4e7d6', 0.9, 0.2); s.lay(s.ell(1.35, az + 4.0, 1.0, 1.35, -15), '#b5776a', 0.2, 0.95)               # medial lemniscus, MLF, nucleus of the third nerve
    for i in range(7): t = i / 6; s.line([(1.5, az + 5.2), (3.2 + 2.6 * t, az + 9.4), (3.0 + 1.8 * t, az + 13.6), (2.5 + 0.35 * t, az + 16.8)], 0.17, '#fbf1e2', 0.8, 0.10)
    s.lay(aq - 0.15, CSF, 0.15); s.lay(np.abs(aq) - 0.2, '#e6b9a4', 0.2, 0.6); s.dots(150, 0.07, '#8c2320', (out < -1) & (sn > 0.3), 9)
    web = ((pd < 0.2) | ((pd < 5.0) & (s.Z > az + 7.2))) & (out < -0.05) & (s.X > 1.6) & (s.X < 19); s.save('midbrain', out, {'weber': web}); return s
def pons():
    s = Slab(-23.5, (-27, 27, -33, 20), 22); s.k = 0.32; po = s.solid('Pons'); st = s.field(B.cached('stem', None), 0); out = np.minimum(po, st); X = np.abs(s.X); zf = s.Z[(out < 0) & (X < 0.5)].min(); zt = s.Z[(out < 0) & (X < 0.5)].max(); H = zt - zf; v = (s.Z - zf) / H; print('pons mid', zf, zt)
    s.lay(out - 0.5, '#dfbfa9', tex=0.03, seed=1); base = ss(0.40, 0.46, v + 0.10 * (X / 18) ** 2)
    wav = np.sin((s.Z + 0.030 * X * X + 0.35 * s.noise(1.2, seed=3)) * 4.1); fine = np.sin((s.Z + 0.030 * X * X + 0.5 * s.noise(0.9, seed=13)) * 9.3); b0 = (1 - base) * 6; s.lay(b0 - 0.6 * wav - 0.35 * fine - 0.1, '#eedcc6', 0.8, 0.75, tex=0.03, seed=2); s.lay(b0 + 0.75 + 0.55 * wav + 0.4 * fine, '#c39581', 0.6, 0.55, tex=0.05, seed=4)
    mcp = 13.5 + 5.0 * v - X; s.lay(mcp, '#f1e1cd', 2.2, 0.9, tex=0.02, seed=5); s.lay(np.maximum(mcp, 0.9 - s.noise(0.35, (0.7, 3.0), 6)), '#d9bca4', 0.7, 0.55); s.lay(np.maximum(np.abs(out + 0.55) - 0.5, zf + 2.0 - s.Z + 0 * X), '#e9d2bb', 0.4, 0.5)
    g = np.random.default_rng(3)
    for ix in range(5):
        for iy in range(3): cx_, cz_ = 3.2 + 1.55 * ix + g.normal() * 0.22 + 0.4 * (iy % 2), zf + H * (0.60 + 0.092 * iy) + g.normal() * 0.18 - 0.05 * (ix - 2) ** 2; r_ = g.uniform(0.62, 0.86) * (1 - 0.12 * abs(ix - 2)); s.lay(s.ell(cx_, cz_, r_ * 1.05, r_ * 0.80, g.uniform(-30, 30)) - 0.22, '#c0907c', 0.2, 0.75); s.lay(s.ell(cx_, cz_, r_, r_ * 0.72, g.uniform(-30, 30)), '#faeedc', 0.16, 0.97, tex=0.03)          # the motor fibres, broken into bundles
    s.line([(0.8, zf + H * 0.375), (5.0, zf + H * 0.37), (9.0, zf + H * 0.36)], 1.9, '#f3e5d2', 0.85, 0.35); s.lay(s.ell(0.85, zf + H * 0.085, 0.75, 0.8), '#faf0e0', 0.15, 0.95); s.lay(s.ell(2.6, zf + H * 0.085, 1.45, 1.05, -8), '#b97c6d', 0.25, 0.92, tex=0.05)         # medial lemniscus, MLF, abducens nucleus
    s.lay(s.ell(7.4, zf + H * 0.235, 1.15, 1.5, 12), '#b97c6d', 0.3, 0.85); s.lay(s.ell(10.4, zf + H * 0.24, 1.0, 1.9, 15), '#f1e2ce', 0.3, 0.8); s.lay(s.ell(7.6, zf + H * 0.05, 3.2, 1.2, 14), '#c08c7b', 0.5, 0.7); s.lay(s.ell(4.2, zf + H * 0.24, 1.5, 2.2, 0), '#d0a692', 0.7, 0.7)
    s.line([(6.8, zf + H * 0.24), (3.6, zf + H * 0.16), (1.5, zf + H * 0.02 + 0.9), (3.6, zf + 0.75), (6.6, zf + H * 0.10), (9.6, zf + H * 0.36), (12.2, zf + H * 0.60)], 0.55, '#fcf3e6', 0.9, 0.15); s.line([(2.7, zf + H * 0.12), (3.6, zf + H * 0.45), (4.0, zf + H * 0.92)], 0.35, '#fcf3e6', 0.75, 0.12)       # the facial nerve's loop, and the sixth nerve running forward
    s.lay(np.maximum(s.Z - zf + 9.0, X - 14), '#f0e0cb', 1.2, 0.85, tex=0.03, seed=16); s.lay(np.abs(s.X) - 0.07 + 9 * (v > 0.44), '#c69a86', 0.15, 0.6); s.dots(170, 0.07, '#8c2320', out < -1, 9)
    ins = (out < -0.05) & (s.X > 0); s.save('pons', out, {'pons-ventral': ins & (v > 0.47) & (s.X > 1.0) & (s.X < 13.5), 'one-half': ins & (v < 0.33) & (v > -0.12) & (s.X < 5.4), 'mlf': (s.ell(1.0, zf + H * 0.095, 1.25, 1.35) < 0) & (s.X > 0.05) & (out < 0)}); return s
def medulla():
    s = Slab(-42.4, (-17, 17, -23, 9), 32); s.k = 0.24; md = s.solid('Medulla_oblongata'); py = s.solid('Pyramid_of_medulla_oblongata'); ol = s.solid('Olive'); st = s.field(B.cached('stem', None), 0); out = np.minimum(np.minimum(np.minimum(md, py), ol), st + 0.1); X = np.abs(s.X); zf = -14.0; zt = s.Z[(out < 0) & (X < 2.5)].max(); H = zt - zf; print('medulla', zf, zt, 'olive', np.abs(s.X)[ol < 0].mean(), s.Z[ol < 0].mean(), 'pyr', X[py < 0].mean(), s.Z[py < 0].mean())
    s.lay(out - 0.5, '#e0c1ab', tex=0.03, seed=1); s.lay(np.maximum(out, 0.5 - s.noise(0.35, seed=2)), '#d2a994', 0.5, 0.4); s.lay(py + 0.15, '#f7ead7', 0.2, tex=0.02, seed=3); s.lay(np.abs(py + 0.1) - 0.12, '#c99f8b', 0.15, 0.6)
    ox, oz = X[ol < 0].mean() - 0.25, s.Z[ol < 0].mean(); sx, sz = np.ptp(X[ol < 0]) / 2 - 0.75, np.ptp(s.Z[ol < 0]) / 2 - 0.85; s.lay(ol + 0.05, '#efddc8', 0.3); t_ = np.linspace(2.62 - 2 * np.pi + 0.36, 2.62 - 0.52, 420); wob = 1 + 0.17 * np.sin(t_ * 10.5) + 0.07 * np.sin(t_ * 23 + 1); fol = np.full(X.shape, 1e9)
    for q0, q1 in zip(ox + sx * wob * np.cos(t_), oz + sz * wob * np.sin(t_)): np.minimum(fol, np.hypot(X - q0, s.Z - q1), out=fol)
    s.lay(fol - 0.42, '#d9b39d', 0.2, 0.7); s.lay(fol - 0.24, '#a4695a', 0.12, 0.97, tex=0.05)      # the folded sheet of the inferior olive
    top = zt - 5.2; s.lay(np.maximum(np.maximum(X - 1.55, 0.12 - X), np.maximum(s.Z - top, zf + H * 0.34 - s.Z)), '#f4e6d3', 0.25, 0.9); s.lay(s.ell(0.85, zf + H * 0.28, 0.65, 0.85), '#faf0e0', 0.15, 0.95)                                       # medial lemniscus upright at the midline, MLF behind it
    s.lay(s.ell(1.55, zf + 1.35, 1.05, 1.0, -10), '#b5776a', 0.2, 0.95, tex=0.05); s.lay(s.ell(3.4, zf + 0.35, 1.05, 0.7, 25), '#bd8674', 0.25, 0.9); s.lay(s.ell(4.9, zf + 0.1, 0.5, 0.5), '#f7ead7', 0.12, 0.95); s.lay(np.abs(s.ell(4.9, zf + 0.1, 0.8, 0.8)) - 0.18, '#b98070', 0.15, 0.8); s.lay(s.ell(6.1, zf + 2.2, 0.6, 0.7), '#b5776a', 0.2, 0.9)
    s.lay(np.maximum(s.ell(9.0, zf - 3.6, 2.6, 2.3, -10), out + 0.1), '#f6e9d6', 0.35, 0.9); s.lay(s.ell(8.7, zf - 0.2, 1.15, 1.55, -15), '#bf8b7a', 0.3, 0.92, tex=0.04); s.lay(np.maximum(np.maximum(np.abs(s.ell(8.7, zf - 0.2, 1.7, 2.1, -15)) - 0.34, 8.4 - X), out + 0.05), '#f6e9d6', 0.2, 0.9)      # spinal tract and nucleus of V, inferior peduncle, vestibular and cuneate nuclei
    s.lay(np.maximum(s.Z - zf - 0.4, 1.0 - X), '#eedbc5', 0.7, 0.8, tex=0.03, seed=14); s.lay(s.ell(2.9, zf - 2.9, 0.95, 1.9, -8), '#bf8b7a', 0.3, 0.85, tex=0.05); s.lay(s.ell(5.9, zf - 2.9, 1.25, 1.35, 25), '#bf8b7a', 0.35, 0.8, tex=0.05)      # gracile and cuneate nuclei beside the ventricle
    s.line([(1.7, zf + 1.9), (2.6, zf + H * 0.42), (4.2, zf + H * 0.60), (6.3, zf + H * 0.80)], 0.28, '#fcf3e6', 0.85, 0.10); s.lay(s.ell(9.3, zf + 2.4, 1.0, 0.55, -20), '#f1e2ce', 0.3, 0.8)
    s.lay(s.ell(0, zf - 0.75, 0.30, 0.85), CSF, 0.22); s.lay(np.maximum(np.abs(np.hypot(s.X, (s.Z - zf + 0.75) * 0.55) - 0.75) - 0.15, 0), '#d9a08c', 0.12, 0.7); s.lay(np.maximum(X - 0.07, s.Z - zf + 1.9), '#b98672', 0.10, 0.7); s.lay(np.abs(s.X) - 0.06 + 9 * (s.Z > top + 0.5), '#c69a86', 0.12, 0.6); s.dots(130, 0.06, '#8c2320', out < -0.7, 9)
    ins = (out < -0.05) & (s.X > 0); lat = ins & (s.X > 4.0) & (ol > 0.15) & (s.Z < oz + 0.6) & (s.Z > zf - 5.4); lab, n = nd.label(lat); lat = lab == 1 + np.argmax([(lab == i + 1).sum() for i in range(n)]); med = ins & (((py < 0.25)) | (s.X < 2.9)) & (ol > 0.2) & (s.Z > zf + 0.2)
    s.save('medulla', out, {'medulla-lateral': lat, 'medulla-medial': med}); return s
def cord():
    s = Slab(1300 - 1612.0, (-9.2, 9.2, -72.5, -57.5), 62); s.k = 0.13; out = s.solid('White_matter_of_spinal_cord', both=False); ah = s.solid('Anterior_horn_of_spinal_cord', both=False); X = np.abs(s.X); zf = s.Z[out < 0].min(); zt = s.Z[out < 0].max(); H = zt - zf; W = X[out < 0].max(); print('cord', zf, zt, W); zc = zf + H * 0.55; v = s.Z - zc; k = W / 6.7
    s.lay(out - 0.5, '#f3e4d1', tex=0.02, seed=1); s.lay(np.maximum(out, 0.9 - s.noise(0.10, seed=2)), '#e2c9b1', 0.12, 0.45)
    # the grey butterfly, smooth: a broad front horn, a slim back horn that nearly reaches the surface, and the bar between them
    front = s.ell(1.95 * k, zc + 1.75 * k, 1.35 * k, 1.5 * k, 20); neck = np.full(s.X.shape, 1e9); bk = B.path(np.c_[np.array([(0.0, zc), (1.1 * k, zc + 0.15 * k), (1.75 * k, zc - 0.8 * k), (2.3 * k, zc - 2.2 * k), (2.9 * k, zc - 3.75 * k)]), np.zeros(5)], 70); wd = np.interp(np.linspace(0, 1, 70), [0, 0.2, 0.5, 0.8, 1], [0.42, 0.62, 0.55, 0.62, 0.28]) * k; mid = np.full(s.X.shape, 1e9)
    for q, r in zip(bk, wd): neck = np.minimum(neck, np.hypot(X - q[0], s.Z - q[1]) - r)
    lath = s.ell(2.75 * k, zc + 0.35 * k, 0.55 * k, 0.42 * k); g = B.smooth_union(B.smooth_union(front, neck, 0.5 * k), lath, 0.35 * k); g = g + 0.05 * k * s.noise(0.22, seed=5); s.lay(g, '#bf8a7a', 0.10, tex=0.05, seed=3); s.lay(np.maximum(np.abs(g) - 0.10, 0), '#a97263', 0.10, 0.25); s.lay(s.ell(2.75 * k, zc - 3.35 * k, 0.50 * k, 0.65 * k, 18), '#d8ab98', 0.12, 0.7)
    s.lay(np.hypot(s.X, s.Z - zc) - 0.20 * k, CSF, 0.05); s.lay(np.abs(np.hypot(s.X, s.Z - zc) - 0.34 * k) - 0.08, '#d9a08c', 0.06, 0.8)
    fis = np.maximum(X - 0.16 * k * (0.5 + 0.5 * ss(zc + 1.2 * k, zt, s.Z)), zc + 0.95 * k - s.Z); s.lay(fis, '#5a211e', 0.07, 0.95); s.lay(np.maximum(X - 0.045 * k, s.Z - zc + 0.6 * k), '#c79f88', 0.05, 0.7); s.line([(1.0 * k, zc - 1.6 * k), (1.35 * k, zf + 0.3 * k)], 0.06 * k, '#cda890', 0.5, 0.05); s.dots(70, 0.035, '#8c2320', out < -0.4, 9)
    ins = out < -0.03; lcst = s.ell(3.95 * k, zc - 1.7 * k, 1.35 * k, 1.35 * k) < 0; dc = (X < bk[:, 0].max()) & (g > 0) & (s.Z < zc - 0.3 * k) & (X < np.interp(s.Z, bk[::-1, 1], bk[::-1, 0]))
    s.save('cord', out, {'cord-hemi': ins & (s.X > 0), 'cord-complete': ins, 'cord-anterior': ins & ((s.Z > zc - 0.9 * k) | ((X > 2.35 * k) & (s.Z > zc - 3.0 * k))) & ~dc, 'cord-central': (np.hypot(s.X / 2.5, (s.Z - zc - 0.1 * k) / 1.35) < k), 'cord-posterolateral': ins & (dc | lcst)}, dict(zc=float(zc), half=float(W))); return s
def one(n): globals()[n](); return n, CUTS[n]
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); do = sys.argv[3].split(',') if len(sys.argv) > 3 else ['deep', 'midbrain', 'pons', 'medulla', 'cord']; p = f'{OUT}/cuts.json'; CUTS.update(json.load(open(p)) if os.path.exists(p) else {})
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as ex:
        for n, c in ex.map(one, do): CUTS[n] = c
    json.dump(CUTS, open(p, 'w'), separators=(',', ':')); print(os.path.getsize(p), 'bytes of places')
