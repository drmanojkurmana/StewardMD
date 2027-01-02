#!/usr/bin/env python3
"""Otós nose: the inside of the right side of the nose and the space behind it, written as one smooth field (below 0 = tissue)
and cut into the surface the Scope Lab flies through (otos-nose.mjs). What grows there is melted into the same field, and
only the part of the surface it changes is kept, so it hangs from the wall without a seam. Dev only; nothing here ships.
  pip install trimesh embreex scipy networkx libigl fast-simplification scikit-image      npm i @gltf-transform/cli
  python3 tools/otos-nose.py raw.glb            then  gltf-transform meshopt raw.glb otos/scope/nose-1.glb --level medium
Frame, mm: x to the patient's left (septum at x = 4, side wall at about -11), y up from the floor, z out of the nostril (the
nostril is at z = 6, the choana at -66, the back of the nasopharynx at -91). An adult's sizes, the gaps a little wide so a
scope can pass. Vertex colour: R = light reaching the place, G = curvature (0.5 flat, more = ridge), B = septum, A = growth."""
import os, sys
import igl, numpy as np, trimesh, fast_simplification
from concurrent.futures import ProcessPoolExecutor
from scipy.interpolate import PchipInterpolator
from scipy.sparse import coo_matrix, diags
from skimage.measure import marching_cubes

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
G2 = lambda u, v: np.exp(-(u * u + v * v))
def ell(x, y, z, c, r):
    p = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]]; k0 = np.sqrt(sum(q * q for q in p)) + 1e-9
    return k0 * (k0 - 1) / (np.sqrt(sum((q / s) ** 2 for q, s in zip(p, r))) + 1e-9)
def limb(x, y, z, P, R, k=0.0):              # a rounded cord through points P with radii R
    P = np.array(P, float); d = None
    for i in range(len(P) - 1):
        b = P[i + 1] - P[i]; t = np.clip(((x - P[i][0]) * b[0] + (y - P[i][1]) * b[1] + (z - P[i][2]) * b[2]) / (b @ b), 0, 1)
        e = np.sqrt((x - P[i][0] - t * b[0]) ** 2 + (y - P[i][1] - t * b[1]) ** 2 + (z - P[i][2] - t * b[2]) ** 2) - (R[i] + (R[i + 1] - R[i]) * t); d = e if d is None else (smin(d, e, k) if k else np.minimum(d, e))
    return d
def noise(x, y, z, k, seed):                 # soft unevenness, so that no wall is machine-smooth
    rng = np.random.default_rng(seed); s = 0
    for _ in range(9): d = rng.normal(size=3); d *= k / np.linalg.norm(d) * rng.uniform(0.6, 1.3); s = s + np.sin(d[0] * x + d[1] * y + d[2] * z + rng.uniform(0, 6.28))
    return s / 3.0

def sheet(x, y, z, front, back, z0, z1, tip0, tip1, k, small=1.0):
    """A scroll of bone and mucosa that runs from z0 (front) to z1 (back): its cross-section, a chain of (x, y, radius) from
    the attachment to the free edge, flows from `front` to `back`. Both ends are rounded, over tip0 and tip1 mm, and the
    scroll shrinks towards its attachment there, down to `small` of its size."""
    a0, a1 = z0 - tip0, z1 + tip1; zc = np.clip(z, a1, a0); u = (a0 - zc) / (a0 - a1); over = np.where(z > a0, (z - a0) / tip0, np.where(z < a1, (a1 - z) / tip1, 0))
    v = np.clip(np.minimum((a0 + tip0 - z) / (2.2 * tip0), (z - a1 + tip1) / (2.2 * tip1)), 0, 1); grow = small + (1 - small) * np.sqrt(1 - (1 - v) ** 2)
    q = [tuple(f + (b - f) * u for f, b in zip(F, B)) for F, B in zip(front, back)]; ax, ay = q[0][0], q[0][1]; q = [(ax + (px - ax) * grow, ay + (py - ay) * grow, r * (0.4 + 0.6 * grow)) for px, py, r in q]; d = None
    for (x0, y0, r0), (x1, y1, r1) in zip(q, q[1:]):
        bx, by = x1 - x0, y1 - y0; t = np.clip(((x - x0) * bx + (y - y0) * by) / (bx * bx + by * by + 1e-6), 0, 1); r = r0 + (r1 - r0) * t; c = np.sqrt((x - x0 - t * bx) ** 2 + (y - y0 - t * by) ** 2 + (over * r) ** 2) - r; d = c if d is None else smin(d, c, k)
    return d

SEP, MID, CHO, BACK = 4.0, 5.5, -66.0, -91.0
top = PchipInterpolator([-95, -69, -55, -40, -30, -22, -15, -10, -4, 8], [40, 40, 42, 42, 39.5, 33, 26.5, 21, 17.5, 16.5])
low = PchipInterpolator([-95, -60, -20, -10, -3, 8], [0, 0, 0.4, 1.6, 0.2, -0.6])
YK = np.array([-6, 0, 3, 8, 12, 15, 20, 26, 31, 36, 41, 50.0])
WALLS = {8: [-9.4] * 12, -3: [-9.8, -9.9, -10, -9.9, -9.6, -9, -7.6, -6, -5, -4, -3, -3], -10: [-6.8, -7.2, -7.4, -6.9, -5.6, -4.4, -2.4, -1.2, -0.8, -0.8, -0.8, -0.8],
         -18: [-9.4, -10, -10.6, -10.6, -9.7, -8.9, -7.4, -5.6, -4, -2.8, -2, -2], -28: [-10.4, -11.6, -12.8, -13, -11.8, -11, -10.8, -9.6, -7.2, -4.6, -2.6, -2],
         -45: [-10.6, -12, -13.2, -13.4, -12, -11.6, -12, -11.8, -10.2, -7.2, -3.8, -2.6], -60: [-10.4, -11.8, -12.6, -12.4, -11.2, -10.6, -10.6, -10.4, -9.6, -7.6, -5, -4], -72: [-9.6, -10.4, -10.8, -10.6, -10.2, -9.8, -9.6, -9.4, -9, -8, -6.4, -6]}
ZK = sorted(WALLS); side = PchipInterpolator(ZK, np.array([PchipInterpolator(YK, WALLS[k])(np.linspace(-6, 50, 113)) for k in ZK]), axis=0)(np.linspace(-95, 9, 209))
def wall(y, z): i = np.clip((z + 95) / 0.5, 0, 207.999); j = np.clip((y + 6) / 0.5, 0, 111.999); a, b = i.astype(int), j.astype(int); u, v = i - a, j - b; return (side[a, b] * (1 - v) + side[a, b + 1] * v) * (1 - u) + (side[a + 1, b] * (1 - v) + side[a + 1, b + 1] * v) * u

IT_F = [(-13.0, 13.2, 1.6), (-8.6, 13.0, 2.3), (-5.6, 10.0, 3.0), (-5.6, 6.6, 2.9), (-8.0, 5.0, 2.0)]
IT_B = [(-12.4, 12.4, 1.4), (-8.4, 12.0, 1.9), (-6.0, 9.6, 2.5), (-5.9, 7.0, 2.4), (-7.8, 5.8, 1.7)]
def inferior(x, y, z, big=0.0): s = lambda P: [(px + big * dx, py + big * dy, r * (1 + big * 0.72)) for (px, py, r), (dx, dy) in zip(P, [(0, 0), (0.6, 0.9), (2.0, 0.7), (2.0, -0.9), (0.8, -0.8)])]; return sheet(x, y, z, s(IT_F), s(IT_B), -17.5 + 2.6 * big, -62.5, 3.6, 5.0, 1.6, 0.45) + 0.22 * noise(x, y, z, 0.42, 21)
MT_F = [(-5.6, 41.0, 1.3), (-5.2, 33.0, 1.3), (-4.6, 26.0, 1.75), (-4.7, 20.2, 2.45), (-6.0, 18.4, 1.5)]
MT_B = [(-11.0, 27.0, 1.2), (-7.8, 27.2, 1.3), (-5.2, 24.0, 1.6), (-5.2, 18.6, 2.1), (-6.6, 17.2, 1.4)]
def middle(x, y, z): return sheet(x, y, z, MT_F, MT_B, -28.5, -62, 2.6, 4.0, 1.3) + 0.16 * noise(x, y, z, 0.5, 22)
ST_F = [(-6.8, 41, 1.0), (-4.7, 37.0, 1.2), (-4.0, 33.6, 1.55), (-5.0, 31.6, 1.2)]
def superior(x, y, z): return sheet(x, y, z, ST_F, [(-7, 40, 1), (-5.2, 36.4, 1.1), (-4.6, 33.4, 1.35), (-5.6, 31.8, 1.0)], -48.5, -64.5, 1.8, 3, 1.0)

def passage(x, y, z, bare=False):            # air of one side of the nose, from the nostril to the choana (more than 0 = air)
    xl = wall(y, z); h = 0.3; g = np.sqrt(1 + ((wall(y + h, z) - wall(y - h, z)) / (2 * h)) ** 2 + ((wall(y, z + h) - wall(y, z - h)) / (2 * h)) ** 2)
    lat = (x - xl) / g; sept = SEP + 0.30 * noise(0 * x, y, z, 0.16, 31) - 0.55 * np.exp(-((y - 1.2) / 2.2) ** 2) - x
    roof = (top(z) - y) * 0.8; floor = y - low(z); w = smax(-lat, -sept, 0.6); a = -smax(smax(w, -floor, 3.2), -roof, 2.6)
    if not bare:
        t = a
        t = smin(t, inferior(x, y, z), 1.0); t = smin(t, middle(x, y, z), 0.9); t = smin(t, superior(x, y, z), 0.8)
        t = smin(t, ell(x, y, z, (-10.0, 31.5, -25.5), (3.4, 5.2, 5.0)), 2.4)                                             # agger nasi
        t = smax(t, -limb(x, y, z, [(-10.8, 28.0, -35.6), (-11.0, 23.5, -36.8), (-11.4, 19.0, -39.4), (-11.6, 16.4, -44.5)], [0.9, 1.2, 1.3, 0.9], 0.4), 0.7)     # hiatus semilunaris
        t = smin(t, limb(x, y, z, [(-10.8, 29.0, -31.2), (-9.9, 24.5, -32.6), (-9.7, 20.0, -34.8), (-10.1, 16.6, -38.6), (-11.2, 15.2, -43.5)], [1.0, 1.15, 1.25, 1.2, 1.0], 0.5), 0.9)      # uncinate process
        t = smin(t, ell(x, y, z, (-10.8, 24.4, -42.8), (3.3, 4.3, 4.6)), 0.8)                                             # ethmoid bulla
        t = smin(t, np.maximum(np.maximum(np.abs(z + 52.5 + 0.35 * (y - 24)) - 0.8, 17.5 - y), x + 5.5), 1.4)              # basal lamella closes the meatus behind
        a = t
    arch = 26.5 - 0.055 * (x + 2.6) ** 2; end = smax(z + 69.2, (arch - y) * 0.85, 1.2); a = smin(smin(a, end, 1.2), z + 74, 1.0)                                                   # face of the sphenoid above the arch of the choana
    ost = -limb(x, y, z, [(0.6, 32.6, -67.5), (0.4, 32.9, -76)], [1.45, 1.7]); return smax(smin(a, ell(x, y, z, (0.6, 32.6, -70.6), (3.0, 3.6, 1.9)), 0.8), ost, 0.45)
TUBE = [(-13.2, 7.2, -77.0), (-12.3, 11.5, -77.4), (-11.4, 16.2, -78.8), (-10.2, 18.4, -81.8), (-9.3, 15.6, -84.6), (-9.9, 10.6, -85.8), (-11.8, 5.4, -86.2)]
def pharynx(x, y, z):                        # the nasopharynx, both halves
    m = MID - np.abs(x - MID); w = -13.4 + 0.028 * (y - 13) ** 2 * (y > 13); a = -smax(-(m - w) * 0.96, -(29.5 - 0.022 * (x - MID) ** 2 - y), 5.0); a = smin(a, z - BACK - 0.0 - 0.05 * np.maximum(y - 14, 0) ** 1.6, 5.0)
    a = smin(a, y + 0.6 - 0.02 * (x - MID) ** 2, 3.0); a = smin(a, (CHO + 1.0 - z), 1.4)
    a = smax(a, -ell(m, y, z, (-12.6, 17.5, -89.6), (5.6, 8.6, 2.5)), 2.0)                                                 # fossa of Rosenmuller
    a = smax(a, -ell(x, y, z, (MID, -4, -86.5), (11, 8, 3.6)), 1.4)                                                        # down behind the soft palate
    t = smin(a, limb(m, y, z, TUBE, [1.3, 1.5, 1.9, 2.8, 3.2, 2.6, 1.4], 1.2), 2.2)                                  # torus tubarius
    t = smax(t, -limb(m, y, z, [(-10.6, 12.4, -80.8), (-13.5, 13.0, -81.2), (-19, 14.5, -82.0)], [1.9, 1.7, 1.2]), 0.8)     # mouth of the auditory tube
    return smin(t, adenoid(x, y, z, 0.0), 1.6)
def adenoid(x, y, z, big):
    u = x - MID; q = ell(x, y, z, (MID, 28.6 - 6.8 * big, -89.6 + 2.4 * big), (8.0 + 3.0 * big, 5.6 + 6.8 * big, 4.4 + 4.6 * big)); s = u + 0.8 * np.sin(y * 0.35 + 1) + 0.7 * np.sin(y * 0.22 + u * 0.3)
    f = np.abs(np.sin(s * (0.95 - 0.22 * big))); return q + (0.75 + 0.15 * big) * (1 - f) ** 2 + (0.18 + 0.22 * big) * noise(x, y, z, 1.0, 41) + 0.26 * big * noise(x, y, z, 1.9, 42)
def field(p, hole=False, fine=True):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; a = passage(x, y, z); a = smax(a, pharynx(x, y, z), 0.7) if hole or z.min() < -58 else a
    if hole:                                 # the other side of the nose shows through the hole
        o = passage(2 * MID - x, y, z); rim = 0.35 * noise(x, y, z, 0.8, 51); w = np.hypot((y - 11.5) / 1.0, (z + 17.5) / 1.12) - 5.0 + rim; cut = -np.maximum(w, np.abs(x - MID) - 3.2); a = smax(smax(a, o, 0.05), cut, 0.8)
    a = smin(a, -ell(x, y, 0 * z, (-3.0, 8.3, 0), (6.3, 8.8, 60)) + 25 * ss(-3, -16, z), 3.0)                                    # the nostril and vestibule are oval
    a = smax(a, smin(z - 6.0, 40 - np.abs(z), 1), 1.6)                                                                   # out of the nostril
    t = a
    if fine: t = t + 0.06 * noise(x, y, z, 0.45, 1) * ss(4, -6, z) + 0.035 * noise(x, y, z, 1.6, 2)
    return t

# ---- what grows there: name -> (shape, how softly it melts in, box, triangles)
E = lambda c, r: (lambda x, y, z: ell(x, y, z, c, r))
def union(k, *f):
    def g(x, y, z):
        d = f[0](x, y, z)
        for q in f[1:]: d = smin(d, q(x, y, z), k)
        return d
    return g
def bulge(y0, z0, sy, sz, h, p=2):          # the septum pushed out towards the side wall
    return lambda x, y, z: smax((SEP - h * np.exp(-(np.abs((y - y0) / sy) ** p + np.abs((z - z0) / sz) ** p)) - x + 0.02) * 0.85, -64.5 - z, 1.0)
def drop(top_, bot, r0, r1):                 # a sac on a stalk: narrow above, full and rounded below
    top_, bot = np.array(top_, float), np.array(bot, float); mid = top_ + (bot - top_) * 0.45
    return lambda x, y, z: limb(x, y, z, [top_, mid, bot], [r0, r0 + (r1 - r0) * 0.62, r1], 0.8)
POL = [((-8.6, 26, -34), (-6.8, 14.6, -27.5), 0.9, 2.9), ((-8.4, 27, -37), (-3.4, 14.8, -33.5), 0.9, 2.75), ((-9, 27, -33), (-8.0, 20.6, -28.4), 0.9, 2.45), ((-8, 28, -42), (-2.6, 19.6, -37.5), 0.8, 2.1), ((-9, 24, -40), (-6.8, 14.2, -38), 0.9, 2.8), ((-9, 30, -33), (-9.0, 26.0, -27.6), 0.8, 1.9)]
def polyps(x, y, z):
    d = None
    for a, b, r0, r1 in POL: e = drop(a, b, r0, r1)(x, y, z); d = e if d is None else smin(d, e, 0.25)
    return d + 0.10 * noise(x, y, z, 0.7, 61)
def acpolyp(x, y, z): return union(1.2, lambda x, y, z: limb(x, y, z, [(-9.6, 18, -43), (-7.6, 15.6, -50), (-4.8, 14.0, -58)], [1.5, 1.9, 2.8], 1), E((-2.6, 12.6, -64.5), (5.2, 7.2, 7.4)), E((-0.6, 11.4, -72.5), (6.2, 7.6, 7.0)))(x, y, z) + 0.14 * noise(x, y, z, 0.45, 62)
def fronds(seed, mound, box, gap, r, inside=0.2):          # small round fronds packed over a mound, like a mulberry
    rng = np.random.default_rng(seed); v = surf(lambda p: mound(p[..., 0], p[..., 1], p[..., 2]), 0.4, box).vertices; v = v[rng.permutation(len(v))]; v = v[field(v) > -inside]; P = []
    for q in v:
        if not P or (((np.array(P)[:, :3] - q) ** 2).sum(1) > gap * gap).all(): P.append((*q, rng.uniform(*r)))
    P = np.array(P)
    def f(x, y, z):
        d = mound(x, y, z)
        for c in P: d = smin(d, np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) - c[3], 0.30)
        return d
    return f
PAPM = union(0.9, E((-7.6, 21.5, -31.5), (3.4, 5.2, 4.4)), E((-5.6, 16.4, -30.5), (3.7, 3.7, 4.2)), E((-3.6, 20.2, -34), (3.0, 3.8, 4.0)), E((-8.0, 16.6, -36), (3.2, 3.2, 5)))
angio = lambda x, y, z: union(1.3, E((-3.4, 14.6, -66.5), (6.6, 9.2, 8.0)), E((1.8, 9.0, -72.5), (6.6, 7.6, 7.2)), E((2.4, 19.4, -73.5), (6.8, 6.6, 6.8)), E((-6.6, 21, -59.5), (3.4, 4.0, 5.2)))(x, y, z) + 0.30 * noise(x, y, z, 0.42, 64)
def npc(x, y, z): d = union(1.0, E((-8.2, 19.6, -87.2), (6.6, 7.2, 5.6)), E((-2.4, 22.6, -88.2), (6.0, 5.2, 4.8)), E((-9.0, 11.6, -87.4), (4.6, 5.0, 4.2)))(x, y, z); d = d + 0.75 * noise(x, y, z, 0.75, 65) + 0.38 * noise(x, y, z, 1.7, 66); return smax(d, -ell(x, y, z, (-5.6, 18.4, -81.2), (3.2, 3.6, 2.6)), 0.7)    # with an ulcer
def film(h, mask): return lambda x, y, z: field(np.stack([x, y, z], -1)) - h(x, y, z) * mask(x, y, z) + 0.02      # something lying on the surface
def run(P, R, seed, wob=0.3):               # 1 inside a wandering track, 0 outside
    return lambda x, y, z: ss(0.55, -0.75, limb(x, y, z, P, R, 0.6) + wob * noise(x, y, z, 1.1, seed))
BLEED = run([(SEP, 11.6, -13.6), (SEP, 10.2, -13.2), (SEP, 6.4, -12.6), (SEP, 3.0, -11.8), (2.6, 1.6, -10.6), (1.4, 1.4, -8.0)], [1.0, 1.9, 1.0, 1.15, 1.5, 1.7], 71)
PUS = run([(-8.4, 25.0, -35.5), (-8.4, 20.5, -35.0), (-8.6, 16.5, -34.6), (-8.2, 14.8, -31.5), (-6.6, 14.4, -27.0), (-4.0, 12.2, -25.5), (-3.4, 8.6, -25.0), (-4.2, 5.2, -24.6)], [2.2, 2.3, 2.3, 2.4, 1.9, 1.7, 1.3, 1.0], 72)
KINDS = {
    'deviation': (bulge(17, -27, 11.5, 14, 5.0), 0.4, [(-4, 7), (0.5, 41), (-60, 3)], 5200),
    'spur': (lambda x, y, z: smax((SEP - 6.4 * np.exp(-np.abs((y - 5.6 - 0.10 * (-24 - z)) / 1.75) ** 1.35 - ((z + 33) / 10.5) ** 4) - x + 0.02) * 0.6, -64 - z, 1), 0.7, [(-5, 7), (0.4, 18), (-49, -17)], 4200),
    'turbinate': (lambda x, y, z: inferior(x, y, z, 1.0), 1.0, [(-15, 5.5), (-4, 21), (-67, -9)], 8000),
    'haematoma': (lambda x, y, z: bulge(11.5, -15, 9.0, 9.5, 6.4, 2.6)(x, y, z) + 0.10 * noise(x, y, z, 0.6, 67), 0.8, [(-6, 7), (-4, 32), (-36, 4)], 4200),
    'polyps': (polyps, 0.35, [(-14, 3), (9, 33), (-48, -22)], 9000), 'ac_polyp': (acpolyp, 0.5, [(-13, 9), (0, 27), (-82, -40)], 7000),
    'papilloma': (None, 0.3, [(-14, 1.5), (10, 30), (-44, -23)], 15000), 'angiofibroma': (angio, 0.6, [(-13, 12), (-1, 30), (-84, -51)], 9000),
    'npc_mass': (npc, 0.6, [(-18, 7), (3, 31), (-94, -74)], 9000), 'adenoid': (lambda x, y, z: adenoid(x, y, z, 1.0), 1.0, [(-9, 20), (4, 32), (-94, -74)], 10000),
    'bleed': (film(lambda x, y, z: 0.55 + 0.35 * ss(9, 11.5, y) + 0.25 * noise(x, y, z, 1.2, 73), BLEED), 0.04, [(-2, 6), (-2, 15), (-18, -4)], 5200), 'pus': (film(lambda x, y, z: 1.0 + 0.30 * noise(x, y, z, 0.9, 74), PUS), 0.04, [(-13, -0.5), (2, 29), (-42, -19)], 7000)}

def surf(f, h, box, clip=0.3):
    ax = [np.arange(lo, hi + h, h) for lo, hi in box]; V = np.empty([len(b) for b in ax], np.float32)
    S = 4; near = np.empty([-(-len(b) // S) for b in ax], np.float32)                    # coarse first, then fine only where the surface can be
    for k in range(near.shape[2]): near[:, :, k] = f(np.stack(np.meshgrid(ax[0][::S], ax[1][::S], ax[2][k * S:k * S + 1], indexing='ij'), -1))[:, :, 0]
    pad = np.pad(near, 1, 'edge'); lo = pad.copy()
    for d in range(3): lo = np.minimum(np.minimum(lo, np.roll(lo, 1, d)), np.roll(lo, -1, d))
    hi = pad.copy()
    for d in range(3): hi = np.maximum(np.maximum(hi, np.roll(hi, 1, d)), np.roll(hi, -1, d))
    act = ((lo * hi <= 0) | (np.abs(pad) < 1.7 * S * h))[1:-1, 1:-1, 1:-1]; up = lambda q: q.repeat(S, 0).repeat(S, 1).repeat(S, 2)[:V.shape[0], :V.shape[1], :V.shape[2]]; V[:] = up(near); A = up(act)
    for k in range(0, len(ax[2]), 12):
        i, j, l = np.nonzero(A[:, :, k:k + 12])
        if len(i): V[i, j, l + k] = f(np.stack([ax[0][i], ax[1][j], ax[2][l + k]], -1))
    v, t, _, _ = marching_cubes(V, 0, spacing=(h,) * 3); v = v + [b[0] for b in ax]
    for _ in range(2): d = f(v); g = gr(f, v); v = v - np.clip(d / np.maximum(0.25, (g * g).sum(1)), -clip, clip)[:, None] * g
    m = trimesh.Trimesh(v, t, process=False); return trimesh.Trimesh(v, t[:, ::-1], process=False) if (m.face_normals * g[t[:, 0]]).sum(1).mean() < 0 else m
gr = lambda f, v: np.stack([f(v + e) - f(v - e) for e in np.eye(3) * 0.03], -1) / 0.06
def lap(m): e = m.edges_unique; n = len(m.vertices); i = np.r_[e[:, 0], e[:, 1]]; j = np.r_[e[:, 1], e[:, 0]]; A = coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr(); return diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
K = 128; u_ = (np.arange(K) + 0.5) / K; w_ = 2 * np.pi * ((np.arange(K) * 0.61803398875) % 1); HEMI = np.stack([np.sqrt(u_) * np.cos(w_), np.sqrt(u_) * np.sin(w_), np.sqrt(1 - u_)], 1)
def light(V, n, m, far=13.0, lift=0.07):
    t1 = np.cross(n, np.where(np.abs(n[:, [2]]) < 0.8, [[0, 0, 1.0]], [[1.0, 0, 0]])); t1 /= np.linalg.norm(t1, axis=1)[:, None]; t2 = np.cross(n, t1); occ = np.zeros(len(V))
    for r in HEMI: q, ri, _ = m.ray.intersects_location(V + n * lift, r[0] * t1 + r[1] * t2 + r[2] * n, multiple_hits=False); occ[ri] += np.exp(-np.linalg.norm(q - V[ri], axis=1) / far)
    return np.clip((1 - occ / K - 0.05) / 0.62, 0, 1)
EYES = np.array([[x, y, z] for z in (4, -1, -6) for x in (-4, 0) for y in (6, 11)] + [[x, y, z] for z in range(-12, -66, -7) for x, y in ((1.6, 5), (1.2, 12), (0.9, 18), (0.8, 25), (0.8, 31), (0.8, 36), (-0.9, 15.2))] + [[-7.6, y, z] for z in (-22, -27) for y in (15, 20, 25)] + [[-8.4, y, -38] for y in (16.5, 18.5)] + [[x, y, z] for z in (-66, -72, -78) for x in (-3, 2, 8) for y in (6, 13, 20)], float)
def whole(name):
    f = (lambda p: field(p, hole=True)) if name == 'perforation' else field; h = 0.34
    m = surf(f, h, [(-20, 26 if name == 'nose' else 26), (-5, 45), (-96, 8.6)]); c = m.triangles_center + m.face_normals * 0.03; seen = np.zeros(len(c), bool); eyes = EYES[f(EYES) > 0.25]
    if name == 'perforation': eyes = eyes[eyes[:, 2] > -45]
    for e in eyes:
        todo = np.where(~seen)[0]; d = e - c[todo]; r = np.linalg.norm(d, axis=1); q = (d * m.face_normals[todo]).sum(1) > 0; todo, d, r = todo[q], d[q] / r[q, None], r[q]
        if len(todo):
            loc, ri, _ = m.ray.intersects_location(c[todo], d, multiple_hits=False); free = np.ones(len(todo), bool); free[ri[np.linalg.norm(loc - c[todo][ri], axis=1) < r[ri]]] = False; seen[todo[free]] = True
    F = m.face_adjacency
    for _ in range(9): a = seen[F[:, 0]] | seen[F[:, 1]]; seen[F[a].ravel()] = True
    m.update_faces(seen & (m.triangles_center[:, 2] < 8.2)); m.remove_unreferenced_vertices(); m = max(m.split(only_watertight=False), key=lambda q: len(q.faces))
    L = lap(m); N = gr(f, m.vertices); N /= np.linalg.norm(N, axis=1)[:, None]; e = m.edges_unique; n = len(m.vertices); dv = m.vertices[e[:, 0]] - m.vertices[e[:, 1]]; dn = N[e[:, 0]] - N[e[:, 1]]; k = (dv * dn).sum(1) / np.maximum(1e-9, (dv * dv).sum(1)); H = np.bincount(np.r_[e[:, 0], e[:, 1]], np.r_[k, k], n) / np.maximum(1, np.bincount(np.r_[e[:, 0], e[:, 1]], minlength=n))
    for _ in range(8): H = 0.4 * H + 0.6 * (L @ H)
    V, T = fast_simplification.simplify(m.vertices.astype(np.float32), m.faces.astype(np.int32), target_count=int(os.environ.get('OTOS_TRIS', 38000 if name == 'nose' else 17000)), agg=4); V = V.astype(float)
    for _ in range(2): d = f(V); g = gr(f, V); V = V - np.clip(d / np.maximum(0.25, (g * g).sum(1)), -0.1, 0.1)[:, None] * g
    n = gr(f, V); n /= np.linalg.norm(n, axis=1)[:, None]; _, fi, q = igl.point_mesh_squared_distance(V, np.asarray(m.vertices), np.asarray(m.faces, np.int64)); cur = H[np.asarray(m.faces)[fi]].mean(1)
    ao = light(V, n, m); lo = trimesh.Trimesh(V, T, process=False); ao = 0.6 * ao + 0.4 * (lap(lo) @ ao); sep = ss(2.2, 3.2, V[:, 0]) * ss(-66, -64, V[:, 2])
    return name, V, T, n, np.stack([ao, 0.5 + 0.5 * np.tanh(cur * 1.2), sep, 0 * ao], 1)
def patch(name):
    g, k, box, target = KINDS[name]
    if name == 'papilloma': g = fronds(4, PAPM, [(-14, 1.5), (10, 30), (-44, -23)], 1.12, (0.50, 1.10))
    grow = lambda p: g(p[..., 0], p[..., 1], p[..., 2]); both = lambda p: smin(field(p), grow(p), k); h = 0.2 if name in ('papilloma', 'bleed', 'polyps', 'pus') else 0.26
    m = surf(both, h, box, 0.15); v = np.asarray(m.vertices); F = m.faces[(field(v) > 0.015)[m.faces].any(1)]
    for _ in range(3): on = np.zeros(len(v), bool); on[F.ravel()] = True; F = m.faces[on[m.faces].any(1)]
    m = trimesh.Trimesh(v, F, process=False); m.remove_unreferenced_vertices(); P = m.split(only_watertight=False); big = max(P, key=lambda q: q.area); m = big if name not in ('polyps', 'papilloma', 'pus') else trimesh.util.concatenate([q for q in P if q.area > 6])
    V, T = fast_simplification.simplify(m.vertices.astype(np.float32), m.faces.astype(np.int32), target_count=min(target, int(0.95 * len(m.faces))), agg=3); V = V.astype(float); d = both(V); n = gr(both, V); V = V - np.clip(d / np.maximum(0.25, (n * n).sum(1)), -0.08, 0.08)[:, None] * n; n = gr(both, V); n /= np.linalg.norm(n, axis=1)[:, None]
    off = field(V); V = V + n * (0.05 * (1 - ss(0.0, 0.12, off)))[:, None]; room = [(lo - 7, min(hi + 7, 8.6)) if i == 2 else (lo - 7, hi + 7) for i, (lo, hi) in enumerate(box)]; ao = light(V, n, surf(both, 0.45, room), lift=0.30); w = ss(0.05, 1.0, off); ao = w * ao + (1 - w) * light(V, n, surf(field, 0.45, room), lift=0.30)      # at its edge a patch is lit like the wall it joins
    h = 0.35; crown = 0.5 + 0.5 * np.tanh((sum(both(V + e) + both(V - e) for e in np.eye(3) * h) - 6 * both(V)) / h ** 2 * 0.30 - 0.25); return name, V, T, n, np.stack([ao, crown, ss(2.2, 3.2, V[:, 0]) * ss(-66, -64, V[:, 2]), ss(0.03, {'bleed': 0.16, 'pus': 0.16, 'haematoma': 2.6, 'turbinate': 1.6}.get(name, 0.9), off)], 1)
def job(n): return whole(n) if n in ('nose', 'perforation') else patch(n)
if __name__ == '__main__':
    only = sys.argv[2].split(',') if len(sys.argv) > 2 else ['nose', 'perforation'] + list(KINDS); scene = trimesh.Scene()
    with ProcessPoolExecutor(int(os.environ.get('JOBS', 4))) as ex:
        for name, V, T, n, c in ex.map(job, only):
            q = trimesh.Trimesh(V, T, vertex_normals=n, process=False); q.visual = trimesh.visual.ColorVisuals(q, vertex_colors=(np.clip(c, 0, 1) * 255).round().astype(np.uint8)); scene.add_geometry(q, node_name=name, geom_name=name); print(name, len(V), len(T), V.min(0).round(1), V.max(0).round(1), 'light', np.percentile(c[:, 0], [5, 50, 95]).round(2), flush=True)
    scene.export(sys.argv[1], include_normals=True)
