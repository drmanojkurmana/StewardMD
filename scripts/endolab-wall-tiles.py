#!/usr/bin/env python3
"""Make the seamless wall tiles of the 3D view (assets/endolab/wall-*.jpg) from the real, credited photos in assets/endolab.

Each photo is evened out (its own blurred self divided away, glints masked), so only the tissue's detail is left as a ratio
round 1. Patches of that are laid on a tile that wraps on all sides, each cut to its neighbours along the line where they
differ least (image quilting, Efros and Freeman 2001). Stored as 128 x ratio, so the shader multiplies tissue colour by it.
Usage, from the repository root:  python3 scripts/endolab-wall-tiles.py [name]
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

A = "assets/endolab/"
SRC = {
    "colon": (["atlas-polyps-%d.webp" % i for i in (47, 47, 85, 61, 75, 78, 87, 90, 91, 62)] + ["atlas-cecum-%d.webp" % i for i in (2, 7, 19)] + ["atlas-ulcerative-colitis-grade-0-1-6.webp"], 136, 1.35, 0.70),
    "gastric": (["atlas-pylorus-%d.webp" % i for i in (1, 6, 7, 9, 11, 14, 17, 18, 21, 23, 24, 27)] + ["atlas-retroflex-stomach-%d.webp" % i for i in (8, 9, 12)], 96, 1.5, 0.86),
    "squamous": (["atlas-z-line-%d.webp" % i for i in (1, 2, 6, 9, 11, 14, 16, 24, 25)] + ["ph-zline-%d.jpg" % i for i in (3, 4)], 104, 1.35, 0.86),
    "duodenum": (["og-%03d.jpg" % i for i in range(239, 272)], 80, 1.5, 0.88),
}
N, STEP = 512, 64
rng = np.random.default_rng(7)


def blur(a, s):
    pad = int(3 * s)
    p = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), mode="reflect")
    k = np.exp(-0.5 * (np.arange(-pad, pad + 1) / s) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        p = np.apply_along_axis(np.convolve, ax, p, k, mode="same")
    return p[pad:-pad, pad:-pad]


def detail(f, sigma=26):
    im = Image.open(A + f).convert("RGB")
    a = np.asarray(im, float) / 255
    lum = a.mean(2)
    soft = np.asarray(im.filter(ImageFilter.GaussianBlur(9)), float).mean(2) / 255
    bad = (a.min(2) > 0.80) | (lum > soft + 0.16) | (lum < 0.13) | (lum > 0.93)
    grown = np.asarray(Image.fromarray((bad * 255).astype("uint8")).filter(ImageFilter.MaxFilter(9))) > 0
    ok = (~grown).astype(float)[..., None]
    lg = np.log(np.clip(a, 0.02, 1))
    fill = blur(lg * ok, sigma) / np.maximum(blur(ok, sigma), 1e-3)
    r = np.exp((lg - fill) * ok)
    edge = np.zeros_like(lum, bool)
    m = 14
    edge[:m], edge[-m:], edge[:, :m], edge[:, -m:] = True, True, True, True
    # Folds and lesion edges are shape, not surface: leave out where the evened-out light itself changes fast.
    gy, gx = np.gradient(fill.mean(2))
    return r, grown | edge | (np.hypot(gy, gx) > 0.014)


def cut(err):
    """Cheapest path down an overlap (rows x width): True where the new patch is used."""
    h, w = err.shape
    c = err.copy()
    for y in range(1, h):
        p = np.pad(c[y - 1], 1, constant_values=np.inf)
        c[y] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
    x = int(c[-1].argmin())
    out = np.zeros((h, w), bool)
    for y in range(h - 1, -1, -1):
        out[y, x:] = True
        if y:
            lo, hi = max(0, x - 1), min(w, x + 2)
            x = lo + int(c[y - 1, lo:hi].argmin())
    return out


def tile(name):
    files, block, gain, dark = SRC[name]
    src = [detail(f) for f in files]
    print(name, "usable", " ".join("%d%%" % (100 * (~b).mean()) for _, b in src))
    ov = block - STEP
    cand = []
    for r, b in src:
        got = 0
        for _ in range(4000):
            y, x = rng.integers(0, r.shape[0] - block), rng.integers(0, r.shape[1] - block)
            if b[y:y + block, x:x + block].mean() < 0.03:
                p = np.rot90(r[y:y + block, x:x + block], int(rng.integers(0, 4)))
                cand.append(p[:, ::-1] if rng.random() < 0.5 else p)
                got += 1
                if got >= 60:
                    break
    cand = np.stack(cand).astype(np.float32)
    lum = cand.mean(3)
    # Surface only: no patch with a very dark or bright spot (a fold's edge, a missed glint) or with light sliding across it.
    small = lum[:, : block // 8 * 8, : block // 8 * 8].reshape(len(lum), block // 8, 8, block // 8, 8).mean((2, 4))
    sd = lum.std((1, 2))
    lo, hi = np.quantile(lum.reshape(len(lum), -1), (0.002, 0.998), axis=1)
    keep = (small.min((1, 2)) > dark) & (small.max((1, 2)) < 2 - dark) & (lo > dark - 0.18) & (hi < 2.12 - dark)
    fine = np.abs(np.diff(lum, axis=2)).mean((1, 2))
    keep &= fine < np.quantile(fine[keep], 0.93)      # nor one that is mostly compression noise
    keep &= sd > np.quantile(sd[keep], 0.45 if name == "colon" else 0.2)      # the flattest carry nothing
    cand, lum = cand[keep], lum[keep]
    cast = cand.mean((1, 2), keepdims=True)
    cand = cand / (cast / cast.mean(3, keepdims=True)) ** 0.75      # each camera's own colour cast
    print("  patches", len(cand))
    out, done = np.ones((N, N, 3), np.float32), np.zeros((N, N), bool)
    for j in range(N // STEP):
        for i in range(N // STEP):
            ys, xs = np.arange(j * STEP, j * STEP + block) % N, np.arange(i * STEP, i * STEP + block) % N
            old, have = out[np.ix_(ys, xs)], done[np.ix_(ys, xs)]
            if have.any():
                e = (((lum - old.mean(2)) ** 2) * have).sum((1, 2)) / have.sum()
                k = int(rng.choice(np.argsort(e)[:4]))
            else:
                k = int(rng.integers(len(cand)))
            new, use = cand[k], np.ones((block, block), bool)
            d = ((new - old) ** 2).sum(2)
            if have[block // 2, 2]:
                use[:, :ov] &= cut(d[:, :ov])
            if have[2, block // 2]:
                use[:ov] &= cut(d[:ov].T).T
            if have[block // 2, -2]:
                use[:, -ov:] &= cut(d[:, ::-1][:, :ov])[:, ::-1]
            if have[-2, block // 2]:
                use[-ov:] &= cut(d[::-1][:ov].T).T[::-1]
            use |= ~have
            w = np.asarray(Image.fromarray((use * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.5)), np.float32)[..., None] / 255
            w = np.where(have[..., None], w, 1)
            out[np.ix_(ys, xs)] = old * (1 - w) + new * w
            done[np.ix_(ys, xs)] = True
    # Even out what is left of large light and dark, on the wrapped tile, and set the mean to exactly 1.
    big = blur(np.tile(out, (3, 3, 1)).astype(float)[N // 2:-N // 2, N // 2:-N // 2], 60)[N // 2:-N // 2, N // 2:-N // 2]
    out = out / big
    out = out / out.mean((0, 1))
    grey = out.mean(2, keepdims=True)
    out = 1 + (grey + (out - grey) * (1.0 if name == "colon" else 0.6) - 1) * gain      # less of the camera's colour noise
    print("  detail sd %.3f" % out.mean(2).std())
    im = Image.fromarray(np.clip(out * 128, 0, 255).astype("uint8"))
    for q in (90, 86, 82, 78, 74, 70, 65):
        im.save(A + "wall-%s.jpg" % name, quality=q, subsampling=0 if q > 80 else 2)
        if len(open(A + "wall-%s.jpg" % name, "rb").read()) < 88 * 1024:
            break


for n in sys.argv[1:] or SRC:
    tile(n)
