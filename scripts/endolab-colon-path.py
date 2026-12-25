#!/usr/bin/env python3
"""Endoscopy Lab: the colonoscopy frames, chosen so that they move like a scope.

Reads every fifth frame of one real withdrawal (REAL-Colon 001-011, CC BY 4.0, 30 frames a second), drops frames with a
water jet, stool, red-out, blur or no lumen, measures the motion between near neighbours (endolab-flow.py) and picks, for
each colon segment, the runs where the scope really travels: the wall shrinks steadily from one frame to the next, as it
does on the way out (played backwards, that is the way in). Runs are joined by as few cuts as possible.
Writes assets/endolab/rc-NNN.jpg, rc.json and rc-flow.json.

Usage: python3 scripts/endolab-colon-path.py measure   (about 2 minutes, cached in .claude-tmp/colon)
       python3 scripts/endolab-colon-path.py ship      (seconds)
"""
import importlib.util, json, math, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "endolab")
SRC = "/Users/mkk/Downloads/Approved Images for Reuse/001-011_frames/001-011_%d.jpg"
TMP = os.path.join(HERE, "..", ".claude-tmp", "colon")
_s = importlib.util.spec_from_file_location("flow", os.path.join(HERE, "endolab-flow.py"))
FL = importlib.util.module_from_spec(_s); _s.loader.exec_module(FL)


def pair(job):   # a name of this file, so worker processes can find it
    return FL.pair(job)


# Source frame ranges of each segment (reviewed 2026-12-15) and how many frames to keep, about 3.7 for each cm.
SEGS = [("caecum", 11362, 12450, 26), ("ascending", 12504, 13627, 38), ("hepatic", 13670, 14358, 18), ("transverse", 14426, 16883, 66),
        ("splenic", 16885, 17016, 12), ("descending", 17017, 19245, 46), ("sigmoid", 19260, 21025, 88), ("rectum", 21083, 23362, 50)]
EVERY, STEPS, SIDE = 5, (1, 2, 3, 4, 6, 8), 448
# The original endoscopist's water jet, and long looks at bare wall.
JETS = [(11484, 11535), (12551, 12812), (15478, 15614), (15633, 15679), (17124, 17150), (17554, 17975), (18654, 18880), (19397, 19423), (22370, 22401), (17394, 17420), (18614, 18640)]
AVOID = [(20905, 21085)] + JETS   # never shown: a possible real polyp that the case does not list, so a trainee could not score it


def box():
    mx = None
    for f in range(11400, 23300, 1300):
        a = np.asarray(Image.open(SRC % f)).max(axis=2)
        mx = a if mx is None else np.maximum(mx, a)
    c, r = np.where((mx > 15).sum(0) > 50)[0], np.where((mx > 15).sum(1) > 50)[0]
    x0, x1, y0, y1 = int(c[0]), int(c[-1]) + 1, int(r[0]), int(r[-1]) + 1
    s = min(x1 - x0, y1 - y0)
    x, y = max(0, (x0 + x1) // 2 - s // 2), max(0, (y0 + y1) // 2 - s // 2)
    return x, y, x + s, y + s


def look(job):
    f, bx = job
    im = Image.open(SRC % f).convert("RGB").crop(bx)
    im.resize((96, 96), Image.LANCZOS).save(os.path.join(TMP, "%d.png" % f))
    a = np.asarray(im.resize((270, 270), Image.BOX), float)
    g = np.asarray(im.resize((540, 540), Image.BOX).convert("L"), float)
    yy, xx = np.mgrid[0:270, 0:270] / 269.0 - 0.5
    oct_ = np.abs(xx) + np.abs(yy) < 0.74
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    L, mxc, mnc = a @ [0.299, 0.587, 0.114], a.max(2), a.min(2)
    sat = (mxc - mnc) / (mxc + 1)
    lap = g[1:-1, 1:-1] * -4 + g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:]
    # A jet or spray: pale and colourless over an area, which no lit mucosa is. Glare spots are small: opened away.
    pale = Image.fromarray((((sat < 0.3) & (L > 75) & oct_) * 255).astype("uint8")).filter(ImageFilter.MinFilter(5))
    stool = (R > 110) & (G > 0.68 * R) & (B < 0.55 * G) & oct_
    red = (R > 120) & (R > 2 * G) & (sat > 0.8) & oct_
    inner = np.hypot(xx, yy) < 0.455
    med = float(np.median(L[inner]))
    b = np.asarray(Image.fromarray(np.where(inner, L, med).astype("uint8")).filter(ImageFilter.GaussianBlur(4)), float)
    dk = inner & (b <= np.percentile(b[inner], 6))
    ys, xs = np.where(dk)
    rms = math.hypot(xs.std(), ys.std())
    dm = float(b[dk].mean())
    lum = math.sqrt(len(xs) / math.pi) / max(rms, 1e-6) >= 0.62 and med - dm >= 28 and dm / med <= 0.76
    return {"f": f, "sharp": float(lap[4:-4, 4:-4].var()), "pale": float((np.asarray(pale) > 0).sum() / oct_.sum()), "stool": float(stool.sum() / oct_.sum()),
            "red": float(red.sum() / oct_.sum()), "lum": float(L[oct_].mean()), "cx": round(float(xs.mean()) / 270, 4) if lum else None, "cy": round(float(ys.mean()) / 270, 4) if lum else None}


def good(m):
    return m["pale"] < 0.012 and m["stool"] < 0.045 and m["red"] < 0.22 and 45 < m["lum"] < 190 and not any(a <= m["f"] <= b for a, b in AVOID)


def measure():
    os.makedirs(TMP, exist_ok=True)
    bx = box()
    ids = [f for _, a, z, _ in SEGS for f in range(a, z + 1, EVERY)]
    with ProcessPoolExecutor(max_workers=8) as ex:
        ms = list(ex.map(look, [(f, bx) for f in ids], chunksize=20))
        ok = {m["f"] for m in ms if good(m)}
        jobs = [(f, f + k * EVERY) for f in ids if f in ok for k in STEPS if f + k * EVERY in ok]
        p = lambda f: os.path.join(TMP, "%d.png" % f)
        res = list(ex.map(pair, [(p(a), p(b)) for a, b in jobs], chunksize=40))
    json.dump({"box": bx, "look": ms, "pairs": [[a, b] + list(r[1:]) for (a, b), r in zip(jobs, res)]}, open(os.path.join(TMP, "m.json"), "w"))
    print(len(ids), "frames,", len(ok), "clean,", len(jobs), "pairs")


CUTS = (0.9, 0.6, 0.4, 0.28, 0.18, 0.1)   # the price of a cut: the highest that still fills the segment


def choose(nodes, M, E, lam, sharp, cut):
    """Best chain: travel gained on matched steps, less lam a frame and cut for each break."""
    best, top = {}, None     # top: best chain ending anywhere earlier
    for f in nodes:
        m = M[f]
        own = lam + (0.0 if m["cx"] is not None else 0.14) + 0.25 * max(0.0, 1 - m["sharp"] / sharp)
        c = [(-own, None)]
        if top:
            c.append((top[0] - cut - own, top[1]))
        for i, (c0, c1, g, mv) in E.get(f, {}).items():
            if i in best and c1 > 0.5 and g < -0.004:
                c.append((best[i][0] + 9 * min(-g, 0.06) - 0.8 * max(0.0, 0.85 - c1) - 2.5 * max(0.0, mv - 0.05) - own, i))
        best[f] = max(c, key=lambda q: q[0])
        if top is None or best[f][0] > top[0]:
            top = (best[f][0], f)
    out, k = [], top[1]
    while k is not None:
        out.append(k); k = best[k][1]
    return out[::-1]


def ship():
    d = json.load(open(os.path.join(TMP, "m.json")))
    M, E = {m["f"]: m for m in d["look"]}, {}
    for a, b, c0, c1, g, mv in d["pairs"]:
        E.setdefault(b, {})[a] = (c0, c1, g, mv)
    picked, segs = [], {}
    for name, a, z, want in SEGS:
        nodes = [f for f in range(a, z + 1, EVERY) if good(M[f])]
        sharp = float(np.median([M[f]["sharp"] for f in nodes]))
        cut = next((c for c in CUTS if len(choose(nodes, M, E, 0.0, sharp, c)) >= 0.85 * want), CUTS[-1])
        lo, hi = 0.0, 0.6
        for _ in range(18):                        # the price of a frame that gives the wanted number
            lam = (lo + hi) / 2
            n = len(choose(nodes, M, E, lam, sharp, cut))
            lo, hi = (lam, hi) if n > want else (lo, lam)
        c = choose(nodes, M, E, hi, sharp, cut)
        # A run of one or two frames is a flash, not travel.
        rs = [[c[0]]]
        for p, q in zip(c, c[1:]):
            if p in E.get(q, {}) and E[q][p][1] > 0.5 and E[q][p][2] < -0.004:
                rs[-1].append(q)
            else:
                rs.append([q])
        c = [f for x in rs if len(x) > 2 for f in x] or c
        runs = 1 + sum(p not in E.get(q, {}) or E[q][p][2] >= -0.004 or E[q][p][1] <= 0.5 for p, q in zip(c, c[1:]))
        gs = [-E[q][p][2] for p, q in zip(c, c[1:]) if p in E.get(q, {})]
        print("%-11s clean %3d kept %3d runs %2d  travel per step %.3f  lumen %d" % (name, len(nodes), len(c), runs, np.mean(gs or [0]), sum(M[f]["cx"] is not None for f in c)))
        segs[name] = [len(picked), len(picked) + len(c) - 1]
        picked += c
    for x in os.listdir(OUT):
        if x.startswith("rc-") and x.endswith(".jpg"):
            os.remove(os.path.join(OUT, x))
    size = 0
    for i, f in enumerate(picked):
        p = os.path.join(OUT, "rc-%03d.jpg" % i)
        Image.open(SRC % f).convert("RGB").crop(d["box"]).resize((SIDE, SIDE), Image.LANCZOS).save(p, "JPEG", quality=78, progressive=True, optimize=True)
        size += os.path.getsize(p)
    frames = [{"f": f, "cx": M[f]["cx"], "cy": M[f]["cy"], "lumen": M[f]["cx"] is not None, "clear": True} for f in picked]
    json.dump({"source": "REAL-Colon 001-011", "licence": "CC BY 4.0", "fps": 30, "frames": frames, "segments": segs}, open(os.path.join(OUT, "rc.json"), "w"), separators=(",", ":"))
    p = lambda i: os.path.join(OUT, "rc-%03d.jpg" % i)
    near = [i + 1 < len(picked) and 0 < picked[i + 1] - picked[i] <= EVERY * max(STEPS) for i in range(len(picked))]
    with ProcessPoolExecutor(max_workers=8) as ex:
        r = iter(ex.map(pair, [(p(i), p(i + 1)) for i, n in enumerate(near) if n], chunksize=8))
        out = []
        for n in near:
            q = next(r) if n else None
            out.append(q[0] if q and q[2] > 0.45 else None)
    json.dump({"n": FL.GRID, "k": FL.UNIT, "f": out, "skip": []}, open(os.path.join(OUT, "rc-flow.json"), "w"), separators=(",", ":"))
    print(len(picked), "frames, %.1f MB," % (size / 1e6), sum(x is not None for x in out), "moving steps")


if __name__ == "__main__":
    {"measure": measure, "ship": ship}[sys.argv[1]]()
