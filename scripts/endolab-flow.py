#!/usr/bin/env python3
"""Endoscopy Lab: how the wall moves from each real frame to the next.

For every neighbouring pair in og.json this finds a smooth motion field (pyramid Lucas-Kanade, numpy only), so
the player can slide the wall from one frame into the next instead of dissolving two photos. Written to
og-flow.json: {"n": grid size, "k": units per frame width, "f": [base64 int8 pairs dx,dy row by row, or null],
"skip": [frame numbers]}. null means the pair does not match (a change of patient or a cut): the player dissolves there.
"skip": the endoscopist in the video also pulls back and looks about, so a run in recorded order goes backwards half the
time. In the OGD route segments the frames kept are the path that best moves forward; the others are passed over.

Usage: python3 scripts/endolab-flow.py          (about a minute; run again after any change to the frames)
"""
import base64, json, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "endolab")
GRID, UNIT, SIZE = 12, 400.0, 96


def blur(a, s):
    r = int(3 * s + 1)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        p = np.pad(a, [(r, r) if i == ax else (0, 0) for i in (0, 1)], mode="reflect" if r < a.shape[ax] else "edge")
        a = np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), ax, p)
    return a


def warp(im, dx, dy):
    h, w = im.shape
    Y, X = np.mgrid[0:h, 0:w]
    x, y = np.clip(X + dx, 0, w - 1.001), np.clip(Y + dy, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = x - i, y - j
    return (im[j, i] * (1 - u) + im[j, i + 1] * u) * (1 - v) + (im[j + 1, i] * (1 - u) + im[j + 1, i + 1] * u) * v


def load(p, n):
    g = np.asarray(Image.open(p).convert("L").resize((n, n), Image.LANCZOS), float)
    m = blur(g, n / 12.0)                       # take the lighting out, keep folds and vessels
    return (g - m) / (np.sqrt(blur((g - m) ** 2, n / 8.0)) + 4)


def flow(pa, pb):
    dx = dy = None
    for n in (24, 48, SIZE):
        a, b = load(pa, n), load(pb, n)
        if dx is None:
            dx = dy = np.zeros((n, n))
        else:
            up = lambda f: np.asarray(Image.fromarray(f.astype("float32")).resize((n, n), Image.BICUBIC), float) * 2
            dx, dy = up(dx), up(dy)
        s = n / 14.0
        for _ in range(6):
            bw = warp(b, dx, dy)
            iy, ix = np.gradient((a + bw) / 2)
            it = bw - a
            xx, yy, xy = blur(ix * ix, s) + 0.004, blur(iy * iy, s) + 0.004, blur(ix * iy, s)
            xt, yt = blur(ix * it, s), blur(iy * it, s)
            det = xx * yy - xy * xy
            lim = n / 16.0
            dx = blur(dx - np.clip((yy * xt - xy * yt) / det, -lim, lim), s * 0.6)
            dy = blur(dy - np.clip((xx * yt - xy * xt) / det, -lim, lim), s * 0.6)
    m = SIZE // 10
    c = (slice(m, -m), slice(m, -m))
    cor = lambda p, q: float(np.corrcoef(p[c].ravel(), q[c].ravel())[0, 1])
    return dx / SIZE, dy / SIZE, cor(a, b), cor(a, warp(b, dx, dy))


def pair(job):
    pa, pb = job
    dx, dy, c0, c1 = flow(pa, pb)
    g = lambda f: np.asarray(Image.fromarray(f.astype("float32")).resize((GRID, GRID), Image.BOX), float)
    q = np.clip(np.round(np.stack([g(dx), g(dy)], -1) * UNIT), -127, 127).astype("int8")
    r = np.linspace(-0.5, 0.5, SIZE)
    grow = float((dx * r[None, :] + dy * r[:, None]).sum() / ((r[None, :] ** 2 + r[:, None] ** 2).sum()))
    return base64.b64encode(q.tobytes()).decode(), c0, c1, grow, float(np.hypot(dx, dy).mean())


STEP = 7                     # longest jump, in frames
FIXED = ("pharynx", "uos", "retro")   # already in order


def forward(a, z, clear, path, ex):
    """Frames a..z to keep: the cheapest chain where each step matches and the wall grows towards the viewer."""
    ids = [i for i in range(a, z + 1) if clear[i] or i in (a, z)]
    jobs = [(i, j) for k, i in enumerate(ids) for j in ids[k + 1:k + 1 + STEP]]
    got = dict(zip(jobs, ex.map(pair, [(path(i), path(j)) for i, j in jobs], chunksize=16)))
    best = {ids[0]: (0.0, None)}
    for j in ids[1:]:
        c = []
        for i in ids:
            if (i, j) in got and i in best:
                _, c0, c1, g, mv = got[(i, j)]
                bad = 2.5 if c1 < 0.35 else 2.2 * max(0.0, 0.9 - c1) ** 1.5
                c.append((best[i][0] + bad + 7 * max(0.0, 0.015 - g) + 3 * max(0.0, mv - 0.1) + 0.01, i))
        best[j] = min(c)
    keep, k = [], ids[-1]
    while k is not None:
        keep.append(k)
        k = best[k][1]
    return set(keep)


def main():
    for name, pre in (("og", "og-"),):
        d = json.load(open(os.path.join(OUT, name + ".json")))
        fr, seg = d["frames"], d["segments"]
        path = lambda i: os.path.join(OUT, "%s%03d.jpg" % (pre, i))
        clear, skip = [f.get("clear") is not False for f in fr], []
        with ProcessPoolExecutor(max_workers=6) as ex:
            if name == "og":
                for s, (a, z) in seg.items():
                    if s not in FIXED:
                        keep = forward(a, z, clear, path, ex)
                        skip += [i for i in range(a, z + 1) if i not in keep and clear[i]]
                for i in skip:
                    clear[i] = False
            # Next frame the player steps to: past the unclear and skipped ones.
            nxt = []
            for i in range(len(fr)):
                j = i + 1
                while j < len(fr) - 1 and not clear[j]:
                    j += 1
                nxt.append(j if j < len(fr) and clear[i] else None)
            res = list(ex.map(pair, [(path(i), path(j)) for i, j in enumerate(nxt) if j is not None], chunksize=8))
        res = iter(res)
        out, rows = [], []
        for i, j in enumerate(nxt):
            if j is None:
                out.append(None); continue
            b, c0, c1, g, mv = next(res)
            ok = c1 > 0.35 and c1 > c0
            out.append(b if ok else None)
            rows.append((i, c0, c1, g, mv, ok))
        for s, (a, z) in sorted(seg.items(), key=lambda kv: kv[1]):
            v = [r for r in rows if a <= r[0] < z]
            good = [r for r in v if r[5]]
            if v:
                print("%s %-11s pairs %3d matched %3d  match before %.2f after %.2f  growth %+.3f  growing %d  move %.3f" % (
                    name, s, len(v), len(good), np.mean([r[1] for r in v]), np.mean([r[2] for r in v]),
                    np.mean([r[3] for r in good] or [0]), sum(r[3] > 0.01 for r in good), np.mean([r[4] for r in good] or [0])))
        json.dump({"n": GRID, "k": UNIT, "f": out, "skip": sorted(skip)}, open(os.path.join(OUT, name + "-flow.json"), "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
