#!/usr/bin/env python3
"""Endoscopy Lab: cut the first oesophagus frames again, further left.

In the first seconds of HyperKvasir video 3e3a7ac0 (CC BY 4.0) the scope looks to one side. The square used by
endolab-realogd.py started at x = 648 and cut off the wall left of the lumen, though the octagon shows it. This cuts the
same frames from x = X0, so the lumen sits near the middle with real wall all round. The two corners that fall outside
the octagon are filled by mirroring the wall at its edge; they lie outside the view unless the tip is steered well off.

Usage: python3 scripts/endolab-oes-recrop.py <3e3a7ac0-....avi>
Then run endolab-pharynx-frames.py (it shows og-000 through the sphincter) and endolab-flow.py.
"""
import io, json, os, subprocess, sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "endolab")
OLD, X0, Y0, SIDE, LAST, INSET = 648, 462, 54, 964, 3.6, 62
BLUR = (2.0, 2.1)   # something dark and out of focus at the left edge
# Octagon edges in the 1920x1072 picture: two points on each cut corner. INSET pulls them in, past the dark bevel.
CUTS = [((450, 196), (612, 0)), ((450, 868), (618, 1072))]


def grab(video, t):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-vf", "fps=10,select=eq(n\\,%d)" % round(t * 10), "-frames:v", "1",
                        "-f", "image2pipe", "-c:v", "png", "-"], capture_output=True, check=True)
    return Image.open(io.BytesIO(p.stdout)).convert("RGB")


def fill(a):
    h, w = a.shape[:2]
    Y, X = np.mgrid[0:h, 0:w].astype(float)
    x, y = X + X0, Y + Y0
    for (ax, ay), (bx, by) in CUTS:
        nx, ny = by - ay, ax - bx
        n = np.hypot(nx, ny)
        nx, ny = nx / n, ny / n
        if nx * (1100 - ax) + ny * (536 - ay) < 0:
            nx, ny = -nx, -ny
        d = nx * (x - ax) + ny * (y - ay) - INSET
        m = d < 0
        x, y = np.where(m, x - 2 * d * nx, x), np.where(m, y - 2 * d * ny, y)
    return a[np.clip(y - Y0, 0, h - 1).astype(int), np.clip(x - X0, 0, w - 1).astype(int)]


def main(video):
    jp = os.path.join(OUT, "og.json")
    d = json.load(open(jp))
    a, b = d["segments"]["oesophagus"]
    vid = os.path.basename(video)[:8]
    for i in range(a, b + 1):
        f = d["frames"][i]
        if f["video"][:8] != vid or f["t"] > LAST:
            continue
        p = os.path.join(OUT, "og-%03d.jpg" % i)
        size = Image.open(p).size
        im = grab(video, f["t"])
        if not f.get("x0"):
            was = np.asarray(Image.open(p).convert("L").resize((96, 96)), float)
            now = np.asarray(im.crop((OLD, Y0, OLD + SIDE, Y0 + SIDE)).convert("L").resize((96, 96)), float)
            assert np.corrcoef(was.ravel(), now.ravel())[0, 1] > 0.97, "og-%03d is not this video frame" % i
        cut = fill(np.asarray(im.crop((X0, Y0, X0 + SIDE, Y0 + SIDE))))
        Image.fromarray(cut).resize(size, Image.LANCZOS).save(p, quality=86)
        if f.get("cx") is not None:
            f["cx"] = round(f["cx"] + (f.get("x0", OLD) - X0) / SIDE, 4)
        f["x0"] = X0
        if f["t"] in BLUR:
            f["clear"] = False
        print("og-%03d" % i, "t", f["t"], "cx", f.get("cx"))
    json.dump(d, open(jp, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1])
