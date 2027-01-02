#!/usr/bin/env python3
"""Otós larynx: the shape of the inside of the larynx, written as one smooth field f(p) in mm (below 0 = tissue).
Frame: r to the patient's right, a to the front of the neck, z up; the cords' upper surface is z = 0. The cords stand open:
vocal process 5 mm from the midline at a = -3, front commissure at a = 9.4. An adult man's sizes. Used by tools/otos-larynx.py."""
import os
import numpy as np
from scipy.interpolate import Akima1DInterpolator, CubicSpline, PchipInterpolator, RegularGridInterpolator

MALACIA = os.environ.get('OTOS_FORM') == 'malacia'      # laryngomalacia: leaf curled like an omega, short folds, heavy loose arytenoids
SWOLLEN = os.environ.get('OTOS_FORM') == 'swollen'      # supraglottitis: leaf like a thumb, folds and arytenoids tense with swelling
EDGE_FINE = not (MALACIA or SWOLLEN)         # the usual larynx carries the mucosal wave, so its cords get the finest mesh
C0 = -1.5                                    # contours are star-shaped round (0, C0)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def ell(x, a, z, c, r): p = np.stack([(x - c[0]) / r[0], (a - c[1]) / r[1], (z - c[2]) / r[2]]); k0 = np.sqrt((p ** 2).sum(0)) + 1e-9; q = np.stack([(x - c[0]) / r[0] ** 2, (a - c[1]) / r[1] ** 2, (z - c[2]) / r[2] ** 2]); return k0 * (k0 - 1) / (np.sqrt((q ** 2).sum(0)) + 1e-9)
def limb(x, a, z, P, R, k=0):              # a rounded cord through points P with radii R
    P = np.array(P, float); d = None
    for i in range(len(P) - 1):
        b = P[i + 1] - P[i]; t = np.clip(((x - P[i][0]) * b[0] + (a - P[i][1]) * b[1] + (z - P[i][2]) * b[2]) / (b @ b), 0, 1); e = np.sqrt((x - P[i][0] - t * b[0]) ** 2 + (a - P[i][1] - t * b[1]) ** 2 + (z - P[i][2] - t * b[2]) ** 2) - (R[i] + (R[i + 1] - R[i]) * t); d = e if d is None else (smin(d, e, k) if k else np.minimum(d, e))
    return d

TH = np.linspace(0, np.pi, 181)              # 0 = front, pi = back
def contour(pts):                            # points (x, a) from front to back -> radius at each angle, as one flowing curve
    p = np.array(pts, float); q = np.r_[p[1:3][::-1] * [-1, 1], p, p[-3:-1][::-1] * [-1, 1]]; t = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T) ** 0.5)]; u = np.linspace(t[2], t[-3], 800); c = CubicSpline(t, q)(u) if p[1][1] < p[0][1] - 1.2 * p[1][0] else np.stack([Akima1DInterpolator(t, q[:, k], method='makima')(u) for k in (0, 1)], 1)
    th = np.maximum.accumulate(np.arctan2(np.maximum(c[:, 0], 0), c[:, 1] - C0)); f = np.interp(TH, th, np.hypot(c[:, 0], c[:, 1] - C0))
    for _ in range(3): g = np.r_[f[1], f, f[-2]]; f = 0.25 * g[:-2] + 0.5 * f + 0.25 * g[2:]
    return f
def oval(x, front, back, n=2.0):             # x half width, front and back reach
    t = np.linspace(0, np.pi, 25); m = (front + back) / 2; h = (front - back) / 2; return [(x * np.sin(u) ** (2 / n), m + h * np.sign(np.cos(u)) * np.abs(np.cos(u)) ** (2 / n)) for u in t]

# ---- the airway: contours from the windpipe up to the inlet
EDGE = [(0, 9.4), (0.75, 7.7), (1.95, 4.9), (3.05, 2.1), (4.1, -0.6), (5.0, -3.0), (5.35, -5.2), (4.95, -7.5), (3.6, -9.4), (1.8, -10.4), (0, -10.7)]
e = contour(EDGE); cosv = e / np.hypot(e, np.gradient(e, TH)); deg = np.degrees(TH); front = ss(0, 33, deg); mem = 1 - ss(84, 136, deg)     # no ventricle at the very front, none behind the vocal process
off = lambda d, back, f0=0.0: e + d / np.maximum(0.62, cosv) * (f0 + (1 - f0) * front) * mem + back * (1 - mem)
FALSE = [(0, 8.9), (1.35, 7.4), (3.2, 4.6), (4.95, 1.4), (6.3, -1.8), (6.95, -4.6), (6.5, -7.1), (5.1, -9.1), (2.8, -10.1), (0, -10.5)]
LEV = [(-70, contour(oval(8.6, 2.0, -15.2, 2.3))), (-30, contour(oval(8.7, 5.9, -11.4, 2.3))), (-19, contour(oval(8.8, 7.4, -10.2, 2.2))), (-13, contour(oval(8.4, 8.1, -10.6, 2.0))), (-8, 0.62 * contour(oval(8.0, 8.4, -10.8)) + 0.38 * (e + 1.2)), (-4.6, 0.30 * contour(oval(7.6, 8.6, -10.8)) + 0.70 * (e + 0.8)),
       (-2.4, off(0.62, 0.25)), (-1.2, off(0.10, 0.05)), (-0.55, e), (-0.1, off(0.42, 0.0)), (0.22, off(1.7, 0.02)), (0.5, off(3.9, 0.05)), (0.95, off(5.5, 0.08, 0.06)), (1.7, off(5.9, 0.12, 0.07)), (2.35, off(4.9, 0.15, 0.03)), (3.0, 0.45 * off(3.6, 0.2) + 0.55 * contour(FALSE)), (4.3, contour(FALSE)), (5.3, contour([(0, 8.8), (1.7, 7.5), (3.9, 4.8), (5.7, 1.5), (7.0, -1.8), (7.5, -4.6), (6.9, -7.2), (5.3, -9.3), (2.9, -10.3), (0, -10.7)])),
       (6.2, contour([(0, 8.6), (2.7, 7.6), (5.4, 5.0), (7.4, 1.5), (8.4, -1.8), (8.4, -4.7), (7.4, -7.5), (5.4, -9.5), (2.9, -10.5), (0, -10.9)])),
       (7.2, contour([(0, 8.5), (3.4, 7.7), (6.5, 5.2), (8.6, 1.5), (9.2, -1.9), (8.8, -4.9), (7.6, -7.7), (5.4, -9.7), (2.9, -10.6), (0, -11.0)])),
       (9.0, contour([(0, 8.6), (3.7, 7.8), (7.1, 5.3), (9.2, 1.5), (9.6, -2.0), (9.1, -5.1), (7.7, -7.8), (5.4, -9.8), (2.9, -10.7), (0, -11.1)])), (12.5, contour([(0, 9.3), (4.2, 8.1), (7.6, 5.1), (9.5, 1.6), (10.3, -2.0), (9.8, -5.4), (8.4, -8.4), (5.6, -10.4), (2.9, -11.2), (0, -11.6)])),
       (17, contour([(0, 10.0), (4.6, 8.6), (8.3, 5.3), (10.3, 1.6), (11.4, -1.6), (10.8, -5.8), (9.0, -9.2), (5.8, -11.2), (2.9, -12), (0, -12.3)])), (22, contour([(0, 11.2), (5.0, 9.9), (9.0, 6.3), (10.9, 1.8), (12.2, -1.6), (11.4, -6.2), (9.4, -9.8), (5.8, -11.8), (2.9, -12.6), (0, -13)])), (28, contour([(0, 13.2), (5.4, 12.0), (9.8, 8.0), (11.8, 2.6), (13, -1.6), (12, -6.6), (9.6, -10.4), (5.8, -12.4), (2.9, -13.2), (0, -13.6)])), (36, contour([(0, 21), (5.6, 19), (11, 13), (13.4, 5), (14, -1.6), (12.6, -7), (9.8, -11), (5.8, -13), (2.9, -13.8), (0, -14.2)]))]
if MALACIA: LEV = [l for l in LEV if l[0] < 9] + [(z, contour(c)) for z, c in [
    (9.4, [(0, 8.6), (3.0, 7.6), (5.4, 5.0), (6.6, 1.5), (6.8, -2.0), (6.8, -5.0), (6.1, -7.4), (4.6, -9.2), (2.6, -10.2), (0, -10.6)]), (12.5, [(0, 9.3), (2.8, 8.4), (4.5, 5.8), (4.8, 2.4), (4.8, -1.2), (5.3, -4.4), (5.2, -6.8), (4.2, -8.6), (2.4, -9.6), (0, -10.2)]),
    (17, [(0, 10.6), (2.7, 9.7), (4.3, 7.2), (4.3, 4.0), (3.4, 1.0), (3.9, -2.6), (4.4, -5.8), (3.8, -8.0), (2.2, -9.2), (0, -9.8)]), (22, [(0, 12.4), (2.7, 11.5), (4.5, 9.0), (4.5, 5.6), (3.2, 2.4), (3.5, -2.0), (4.2, -5.6), (3.8, -8.0), (2.2, -9.2), (0, -9.8)]), (28, [(0, 15.0), (2.8, 14.0), (4.7, 11.2), (4.6, 7.4), (3.0, 3.8), (3.3, -1.6), (4.2, -5.6), (3.8, -8.0), (2.2, -9.2), (0, -9.8)]), (36, [(0, 18.6), (2.8, 17.6), (4.7, 14.6), (4.6, 10), (3.0, 5.4), (3.3, -1.6), (4.2, -5.6), (3.8, -8.0), (2.2, -9.2), (0, -9.8)])]]
ZS = np.unique(np.r_[np.arange(-70, -6, 0.25), np.arange(-6, 6, 0.05), np.arange(6, 36.01, 0.25)]).round(3)
RI = PchipInterpolator([l[0] for l in LEV], np.array([l[1] for l in LEV]), axis=0)(ZS)
def blur(R, w, lo, hi):                      # soften kinks between levels, over w mm of height
    k = int(round(w / 0.05)); i = (ZS >= lo) & (ZS <= hi); s = R[i]; ker = np.hanning(2 * k + 3)[1:-1]; ker /= ker.sum(); p = np.pad(s, ((k, k), (0, 0)), 'edge'); R[i] = np.stack([np.convolve(p[:, j], ker, 'valid') for j in range(s.shape[1])], 1); return R
if SWOLLEN: RI = RI - np.interp(deg, [0, 40, 75, 110, 150, 180], [2.0, 2.3, 2.9, 2.5, 1.0, 0.6])[None] * ss(5.5, 12.5, ZS)[:, None] - 0.9 * (ss(2.6, 4.2, ZS) * ss(9, 6, ZS))[:, None] * ss(20, 45, deg)[None]
RI = blur(RI, 0.28, -5.9, 5.9)
# rings of the windpipe: low rounded hoops, open behind; the cricoid is the broad first one
ring = np.where(ZS < -15.5, (0.5 + 0.5 * np.cos(2 * np.pi * (ZS + 18.2) / 4.9)) ** 1.15, 0) * ss(-15.0, -16.6, ZS); RI -= (0.55 * ring)[:, None] * (1 - ss(112, 138, deg))[None]
R_in = RegularGridInterpolator((ZS, TH), RI, bounds_error=False, fill_value=None)

# ---- the collar round the inlet: epiglottis in front, aryepiglottic folds at the sides, arytenoids behind
rim = PchipInterpolator([0, 14, 28, 40, 50, 60, 72, 88, 104, 120, 136, 150, 164, 180], [24.6, 24.3, 23.2, 21.6, 19.8, 17.6, 15.4, 13.6, 12.6, 12.2, 11.8, 10.6, 8.9, 8.0])(deg)
TK = [(-6, 0, 9.0), (-6, 60, 9.0), (-6, 95, 7.0), (-6, 135, 5.0), (-6, 180, 4.6)]
if MALACIA: rim = PchipInterpolator([0, 14, 26, 38, 48, 58, 70, 88, 108, 126, 142, 156, 180], [26.0, 25.7, 24.8, 23.0, 20.4, 17.0, 14.4, 12.6, 11.8, 11.4, 10.6, 9.2, 8.0])(deg)
if SWOLLEN: rim = PchipInterpolator([0, 16, 30, 42, 54, 68, 85, 104, 122, 140, 156, 180], [24.4, 24.2, 23.4, 22.0, 20.2, 18.2, 16.8, 15.8, 15.2, 14.4, 12.4, 10.6])(deg)
def thick():                                 # wall between the airway and the pockets outside it, by height and angle
    a = [0, 35, 60, 95, 125, 150, 180]; T = {-20: [12, 12, 9, 7, 6, 5.5, 5.2], 0: [12, 11, 7.6, 5.4, 4.8, 4.6, 4.6], 5: [10, 8.4, 5.2, 3.7, 3.7, 4.0, 4.2], 9: [6, 5.2, 3.7, 2.8, 3.4, 3.6, 3.5], 13: [2.6, 2.5, 2.5, 2.4, 3.0, 3.0, 2.9], 18: [2.1, 2.1, 2.1, 2.2, 2.6, 2.6, 2.6], 36: [2.0, 2.0, 2.0, 2.0, 2.4, 2.4, 2.4]}
    z = sorted(T); g = PchipInterpolator(a, np.array([T[k] for k in z]), axis=1)(deg); g = PchipInterpolator(z, g, axis=0)(np.clip(ZS, -20, 36)); return g + (np.interp(deg, [0, 40, 75, 110, 150, 180], [5.6, 5.4, 4.6, 4.0, 2.4, 1.8])[None] * ss(5, 13, ZS)[:, None] if SWOLLEN else 0)
core = [l for l in LEV if l[0] < -4 or l[0] > 8]; RO = PchipInterpolator([l[0] for l in core], np.array([l[1] for l in core]), axis=0)(ZS)      # the outer face knows nothing of the ventricle
R_out = RegularGridInterpolator((ZS, TH), RO + thick(), bounds_error=False, fill_value=None)

# ---- the throat round it
WALL = contour([(0, 27), (8, 25.5), (14.5, 19), (18.2, 9), (19, 0), (18.4, -8), (14.8, -14.6), (8, -18.2), (0, -19)])
def noise(x, a, z, k, seed):                 # soft unevenness, so that no wall is machine-smooth
    rng = np.random.default_rng(seed); s = 0
    for _ in range(9): d = rng.normal(size=3); d *= k / np.linalg.norm(d) * rng.uniform(0.6, 1.3); s = s + np.sin(d[0] * x + d[1] * a + d[2] * z + rng.uniform(0, 6.28))
    return s / 3.0

def field(p, fine=True):
    X, a, z = p[..., 0], p[..., 1], p[..., 2]; x = np.sqrt(X * X + 0.0025); th = np.arctan2(x, a - C0); r = np.hypot(x, a - C0); zc = np.clip(z, -70, 36); g = np.stack([zc, th], -1)
    ri, ro = R_in(g), R_out(g); h = 0.04
    slope = lambda F, r0: np.sqrt(1 + ((F(np.stack([np.clip(zc + h, -70, 36), th], -1)) - F(np.stack([np.clip(zc - h, -70, 36), th], -1))) / (2 * h)) ** 2 + ((F(np.stack([zc, np.clip(th + 0.02, 0, np.pi)], -1)) - F(np.stack([zc, np.clip(th - 0.02, 0, np.pi)], -1))) / (0.04 * np.maximum(1.5, r0))) ** 2)
    lumen = (r - ri) / slope(R_in, ri); outer = (r - ro) / slope(R_out, ro)          # lumen < 0 inside the airway
    H = np.interp(th, TH, rim); soft = 1 - ss(-3.4, -1.6, z) * ss(3.4, 1.8, z)
    collar = smax(outer, (z - H) * 0.92, 5.6 if SWOLLEN else 1.9)
    # arytenoids, with the corniculate and cuneiform bumps on top of them
    ary = ell(x, a, z, (6.3, -9.8, 6.6), (3.6, 3.7, 6.2)); collar = smin(collar, ary, 2.2)
    bump = smin(ell(x, a, z, (3.9, -11.7, 10.3), (2.3, 2.5, 3.3)), ell(x, a, z, (7.9, -9.6, 11.2), (2.4, 2.5, 3.2)), 3.0)
    # floor of the pockets: pyriform fossae beside, the gullet behind, the valleculae in front
    fl = np.interp(th, np.radians([0, 20, 40, 50, 60, 75, 95, 120, 150, 180]), [13.5, 13.0, 13.6, 13.6, 7.5, -2.0, -9.0, -11.0, -11, -11]); fl = fl + 0.05 * (r - 15) ** 2 * (th < 2.4)
    fold = limb(x, a, z, [(0, 11, 16.5), (0, 16, 15.6), (0, 22, 17.0), (0, 28, 20)], [1.5, 1.1, 1.3, 2.4]); lat = limb(x, a, z, [(5.6, 9.4, 17.0), (11.5, 11.6, 16.0), (17.5, 13.6, 17.5)] if MALACIA else [(8.8, 9.6, 17.5), (12.6, 11.6, 16.6), (17.5, 13.6, 17.5)], [2.6, 2.6, 3.0] if SWOLLEN else [1.6, 1.6, 2.4])
    w = np.interp(th, TH, WALL); wall = w - r + 0.0; tongue = ell(x, a, z, (0, 33, 22), (17.5, 10.5, 17)) + 0.5 * noise(X, a, z, 1.5, 5) * ss(18, 24, a)
    body = smin(smin(wall, (z - fl) * 0.85, 5.0 - 1.8 * ss(50, 80, np.degrees(th))), tongue, 4.0); body = smin(smin(body, fold, 2.6), lat, 3.0); t = smin(body, collar, 2.2)
    if SWOLLEN: bump = smin(ell(x, a, z, (4.6, -11.6, 11.6), (3.9, 3.7, 4.6)), ell(x, a, z, (8.6, -8.4, 12.4), (3.6, 3.7, 4.0)), 3.0)
    if MALACIA: bump = smin(ell(x, a, z, (3.6, -10.9, 10.6), (2.9, 3.0, 3.7)), ell(x, a, z, (6.3, -8.0, 10.8), (2.9, 3.1, 3.4)), 2.6)
    t = smax(t, -lumen, 0.35 + 1.3 * ss(4.5, 9, z))
    t = smin(t, bump, 3.0)
    # the cushion at the root of the epiglottis, and the pad between the arytenoids
    t = smin(t, ell(x, a, z, (0, 11.4, 8.6), (4.2, 3.4, 3.6)), 2.2)
    if fine: t = t + soft * (0.10 * noise(X, a, z, 0.55, 1) + 0.045 * noise(X, a, z, 1.5, 2)) * (1 - 0.6 * ss(-6, -14, z))
    return t
def grad(p, h=0.03):
    g = np.stack([field(p + d) - field(p - d) for d in np.eye(3) * h], -1) / (2 * h); return g
def edge(a):                                 # the cord's free edge, as x at each a
    q = np.array(EDGE); th = TH; xs, as_ = e * np.sin(th), C0 + e * np.cos(th); o = np.argsort(as_); return np.interp(a, as_[o], xs[o])
