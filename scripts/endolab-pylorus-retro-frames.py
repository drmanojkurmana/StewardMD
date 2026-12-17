#!/usr/bin/env python3
"""Endoscopy Lab: real antrum-to-pylorus and retroflexion frames for the real-look OGD.

Two HyperKvasir stills (CC BY 4.0, labelled images, anatomical landmarks) are cut into far-to-near runs of 384x384
frames and appended to og.json:
  antrum, pylorus, bulb: one pylorus photo, closing on the pyloric opening and going into it (54-66 cm);
  retro: one retroflexed photo of the cardia with the scope shaft, far to near (pulling back in retroflexion).
Run after endolab-pharynx-frames.py (that script truncates og.json from the pharynx frames on).

Usage: python3 scripts/endolab-pylorus-retro-frames.py <pylorus jpg> <retroflex jpg>
Re-running replaces the earlier frames from this script.
"""
import json, os, sys
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "endolab")
BASE = (220, 90, 1130, 1000)  # square inside the octagonal frame of a 1349x1071 HyperKvasir image
PYL = (826, 515)               # pyloric opening in source pixels (6fac5186)
CARDIA = (650, 420)            # where the shaft enters the cardia (c2c96dc8)
MINE = ("antrum", "pylorus", "bulb", "retro")


def run(im, n, aim, zmax, gamma=1.4):
    bx0, by0, bx1, by1 = BASE
    side0 = bx1 - bx0
    cx0, cy0 = (bx0 + bx1) / 2, (by0 + by1) / 2
    for k in range(n):
        t = k / (n - 1)
        side = side0 / (1 + (zmax - 1) * t ** gamma)
        a = t ** 0.8
        cx, cy = cx0 + (aim[0] - cx0) * a, cy0 + (aim[1] - cy0) * a
        x0 = min(max(cx - side / 2, bx0), bx1 - side)
        y0 = min(max(cy - side / 2, by0), by1 - side)
        b = (x0, y0, x0 + side, y0 + side)
        yield k, b, im.crop(tuple(round(v) for v in b)).resize((384, 384), Image.LANCZOS)


def main(pyl_src, retro_src):
    jp = os.path.join(OUT, "og.json")
    d = json.load(open(jp))
    old = [d["segments"].pop(s) for s in MINE if s in d["segments"]]
    if old:
        cut = min(r[0] for r in old)
        for i in range(cut, len(d["frames"])):
            p = os.path.join(OUT, "og-%03d.jpg" % i)
            if os.path.exists(p):
                os.remove(p)
        d["frames"] = d["frames"][:cut]

    im = Image.open(pyl_src).convert("RGB")
    assert im.size == (1349, 1071), im.size
    first, N = len(d["frames"]), 22
    for k, b, fr in run(im, N, PYL, 3.6):
        fr.save(os.path.join(OUT, "og-%03d.jpg" % (first + k)), quality=86)
        side = b[2] - b[0]
        d["frames"].append({"video": "hyperkvasir-pylorus", "t": k, "cx": round((PYL[0] - b[0]) / side, 4),
                            "cy": round((PYL[1] - b[1]) / side, 4), "lumen": True, "clear": True})
    # The antrum closes on the pylorus; the last close-ups (the scope entering the opening) carry the bulb.
    d["segments"]["antrum"] = [first, first + 11]
    d["segments"]["pylorus"] = [first + 12, first + 16]
    d["segments"]["bulb"] = [first + 17, first + N - 1]

    im = Image.open(retro_src).convert("RGB")
    assert im.size == (1349, 1071), im.size
    first, N = len(d["frames"]), 12
    for k, b, fr in run(im, N, CARDIA, 1.6, 1.0):
        fr.save(os.path.join(OUT, "og-%03d.jpg" % (first + k)), quality=86)
        d["frames"].append({"video": "hyperkvasir-retroflex", "t": k, "lumen": False, "clear": True})
    d["segments"]["retro"] = [first, first + N - 1]

    json.dump(d, open(jp, "w"), separators=(",", ":"))
    assert all(0 < f["cx"] < 1 and 0 < f["cy"] < 1 for f in d["frames"] if f.get("lumen") and "cx" in f)
    print({s: d["segments"][s] for s in MINE})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
