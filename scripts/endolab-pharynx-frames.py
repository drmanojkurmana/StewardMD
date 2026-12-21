#!/usr/bin/env python3
"""Endoscopy Lab: hypopharynx frames for the real-look OGD.

No freely licensed real pharynx footage exists, so the pharynx (0-16 cm) and the sphincter (16-19 cm) use one
AI-generated teaching image (Google Gemini, made with the CC BY-SA 3.0 Wikimedia photo Larynx_endo_2.jpg as anatomy
reference). This cuts it into a far-to-near run closing on the oesophageal opening below the larynx. The first frames hold
the whole larynx with both pyriform fossae, so the trainee can look round before going on. The opening stays shut until
the sphincter (16 cm), where the slit is warped open and the first real oesophagus frame (og-000, HyperKvasir, CC BY 4.0)
shows through it: the run ends inside that frame.

Usage: python3 scripts/endolab-pharynx-frames.py <gemini 2048px png>
Replaces the frames of the "pharynx" and "uos" segments in place.
"""
import json, os, sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "endolab")
N, SIZE = 24, 896
SLIT = (960.0, 1468.0)       # middle of the shut opening, source pixels
XMAX = 1890                  # the Gemini mark lies right of this
SIDE0, SIDE1 = 1850.0, 620.0


def smooth(a, b, t):
    t = min(1.0, max(0.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def box(t):
    side = SIDE0 * (SIDE1 / SIDE0) ** t
    a = smooth(0, 0.85, t)
    cx = 965 + (SLIT[0] - 965) * a
    cy = 1115 + (SLIT[1] - 1115) * a
    return min(max(cx - side / 2, 0), XMAX - side), min(max(cy - side / 2, 0), 2048 - side), side


def sample(im, x, y):
    h, w = im.shape[:2]
    x, y = (w - 2) - np.abs(np.abs(x) - (w - 2)), (h - 2) - np.abs(np.abs(y) - (h - 2))   # mirrored past an edge, never streaked
    x, y = np.clip(x, 0, w - 1.001), np.clip(y, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = (x - i)[..., None], (y - j)[..., None]
    return (im[j, i] * (1 - u) + im[j, i + 1] * u) * (1 - v) + (im[j + 1, i] * (1 - u) + im[j + 1, i + 1] * u) * v


def frame(src, oes, lumen, t):
    x0, y0, side = box(t)
    g = (np.arange(SIZE) + 0.5) / SIZE * side
    X, Y = np.meshgrid(x0 + g, y0 + g)
    dx, dy = X - SLIT[0], Y - SLIT[1]
    # Half-width and half-height of the opening: a narrow gap from afar, past the edge of the view at the end.
    w = smooth(0.55, 1.0, t)
    A = 95 + (0.50 * SIDE1 - 95) * w
    B = 5 + (0.47 * SIDE1 - 5) * w ** 0.75     # opens round, not almond shaped
    th = np.arctan2(dy / B, dx / A)
    wob = 1 + 0.05 * np.sin(3 * th + 0.6) + 0.035 * np.sin(5 * th + 2.1) + 0.02 * np.sin(9 * th)
    rho = np.hypot(dx / A, dy / B) / wob
    # The wall gives way: at the rim the tissue comes from the slit itself, and the push fades with distance.
    fall = np.exp(-np.maximum(rho - 1, 0) * np.sqrt(A * B) / 190.0)
    c, s = np.cos(th) * wob, np.sin(th) * wob
    out = sample(src, X - (A - min(A, 130)) * c * fall, Y - B * s * fall)
    d = (rho - 1) * np.sqrt(A * B)                      # roughly pixels from the rim
    out = out * (1 - (0.42 - 0.2 * w) * np.exp(-np.maximum(d, 0) / (26.0 + 30 * w)))[..., None]
    # Beyond the opening: the real oesophagus, dim from afar and full size by the last frame.
    k = oes.shape[0] / (SIDE1 * (0.45 + 0.31 * w))
    lx, ly = lumen[0] * oes.shape[1], lumen[1] * oes.shape[0]
    # Far from the lumen the steps shrink, so the wall never runs out inside the opening (a mirror showed a second ring).
    rr, near, far = np.hypot(dx, dy) * k + 1e-6, 0.30 * oes.shape[0], 0.15 * oes.shape[0]
    g = np.where(rr < near, 1.0, (near + far * (1 - np.exp(-np.maximum(rr - near, 0) / far))) / rr) * k
    inner = sample(oes, lx + dx * g, ly + dy * g)
    shade = (0.42 + 0.58 * w) * (1 - (0.75 - 0.35 * w) * np.exp(np.minimum(d, 0) / (14 + 26 * w)))
    # The lining just inside the rim keeps the warm colour of the throat, and pales further in.
    warm = np.exp(np.minimum(d, 0) / (40 + 60 * w))[..., None]
    inner = inner * shade[..., None] * (1 + warm * (np.array([1.22, 0.80, 0.74]) - 1))
    # A narrow gap is plain dark: a round lumen showing in a slit reads as an eye.
    see = smooth(0.35, 0.85, w)
    inner = inner * see + np.array([46.0, 18.0, 17.0]) * (1 + 0.9 * warm) * (1 - see)
    soft = max(3.0, side / SIZE * 2.5) + 22 * w
    m = np.clip(0.5 - d / (2 * soft), 0, 1)
    m = (m * m * (3 - 2 * m))[..., None]
    out = out * (1 - m) + inner * m
    return Image.fromarray(np.clip(out, 0, 255).astype("uint8")), ((SLIT[0] - x0) / side, (SLIT[1] - y0) / side)


def main(path):
    im = Image.open(path).convert("RGB")
    assert im.size == (2048, 2048), im.size
    src = np.asarray(im).astype(float)
    oes = np.asarray(Image.open(os.path.join(OUT, "og-000.jpg")).convert("RGB")).astype(float)
    jp = os.path.join(OUT, "og.json")
    d = json.load(open(jp))
    lumen = d["frames"][0]["cx"], d["frames"][0]["cy"]   # og-000
    first = d["segments"]["pharynx"][0]
    assert d["segments"]["uos"][1] == first + N - 1, "pharynx and uos must hold %d frames in a row" % N
    for k in range(N):
        # A case starts at 8 cm (frame 8): until there the larynx, both fossae and the opening stay in the picture.
        t = 0.03 * k / 8 if k < 8 else 0.03 + 0.97 * (k - 8) / (N - 9)
        pic, (cx, cy) = frame(src, oes, lumen, t)
        pic.save(os.path.join(OUT, "og-%03d.jpg" % (first + k)), quality=84)
        # "up": the player moves the opening with the tip but never turns the larynx to match it.
        d["frames"][first + k] = {"video": "gemini-hypopharynx", "t": k, "cx": round(cx, 4), "cy": round(cy, 4),
                                  "lumen": True, "clear": True, "up": True}
    json.dump(d, open(jp, "w"), separators=(",", ":"))
    print("pharynx frames", first, "to", first + N - 1)


if __name__ == "__main__":
    main(sys.argv[1])
