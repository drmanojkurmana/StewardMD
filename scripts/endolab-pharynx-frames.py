#!/usr/bin/env python3
"""Endoscopy Lab: hypopharynx frames for the real-look OGD.

No freely licensed real pharynx footage exists, so the pharynx (0-16 cm) uses one AI-generated teaching image
(Google Gemini, made with the CC BY-SA 3.0 Wikimedia photo Larynx_endo_2.jpg as anatomy reference). This cuts it into a
far-to-near run of 384x384 frames closing on the upper oesophageal sphincter slit, appended to og.json as segments
"pharynx" and "uos"; the frame player then steers, turns and cross-fades them like the real frames.

Usage: python3 scripts/endolab-pharynx-frames.py <gemini 2048px png>
Re-running replaces the earlier pharynx frames.
"""
import json, os, sys
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "endolab")
N = 24                       # frames over 0-16 cm
BASE = (104, 0, 1944, 1840)  # square that leaves out the Gemini mark in the bottom-right corner
SLIT = (1000, 1440)          # the closed sphincter slit (lumen) in source pixels
ZMAX = 3.0                   # last frame is a third of the base square, close on the slit


def boxes():
    bx0, by0, bx1, by1 = BASE
    side0 = bx1 - bx0
    cx0, cy0 = (bx0 + bx1) / 2, (by0 + by1) / 2
    for k in range(N):
        t = k / (N - 1)
        side = side0 / (1 + (ZMAX - 1) * t ** 1.4)
        a = t ** 0.8
        cx, cy = cx0 + (SLIT[0] - cx0) * a, cy0 + (SLIT[1] - cy0) * a
        x0 = min(max(cx - side / 2, bx0), bx1 - side)
        y0 = min(max(cy - side / 2, by0), by1 - side)
        yield k, (x0, y0, x0 + side, y0 + side)


def main(src):
    im = Image.open(src).convert("RGB")
    assert im.size == (2048, 2048), im.size
    jp = os.path.join(OUT, "og.json")
    d = json.load(open(jp))
    old = d["segments"].pop("pharynx", None)
    d["segments"].pop("uos", None)
    if old:
        for i in range(old[0], len(d["frames"])):
            p = os.path.join(OUT, "og-%03d.jpg" % i)
            if os.path.exists(p):
                os.remove(p)
        d["frames"] = d["frames"][:old[0]]
    first = len(d["frames"])
    for k, b in boxes():
        side = b[2] - b[0]
        im.crop(tuple(round(v) for v in b)).resize((384, 384), Image.LANCZOS).save(
            os.path.join(OUT, "og-%03d.jpg" % (first + k)), quality=86)
        # The way ahead: from afar the whole hypopharynx (frame centre, larynx kept in view), close up the slit.
        w = (k / (N - 1)) ** 1.2
        lx = (b[0] + b[2]) / 2 + (SLIT[0] - (b[0] + b[2]) / 2) * w
        ly = (b[1] + b[3]) / 2 + (SLIT[1] - (b[1] + b[3]) / 2) * w
        d["frames"].append({"video": "gemini-hypopharynx", "t": k, "cx": round((lx - b[0]) / side, 4),
                            "cy": round((ly - b[1]) / side, 4), "lumen": True, "clear": True})
    # The last close-ups carry the sphincter (16-19 cm) too, so the view runs from this image straight into the real
    # oesophagus frames without the drawn slit in between.
    d["segments"]["pharynx"] = [first, first + N - 7]
    d["segments"]["uos"] = [first + N - 6, first + N - 1]
    json.dump(d, open(jp, "w"), separators=(",", ":"))
    assert all(0 < f["cx"] < 1 and 0 < f["cy"] < 1 for f in d["frames"][first:])
    print("pharynx frames", first, "to", first + N - 1)


if __name__ == "__main__":
    main(sys.argv[1])
