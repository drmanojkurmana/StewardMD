#!/usr/bin/env python3
"""Endoscopy Lab: real-video antrum, pylorus, bulb and retroflexion frames for the real-look OGD.

Cuts HyperKvasir labelled videos (CC BY 4.0) into 384x384 frames after the pharynx frames in og.json:
  antrum: looking down the antrum (f8b700d2), then one HyperKvasir pylorus still (6fac5186) closing on the opening;
  pylorus, bulb: the scope passing the pylorus into the smooth-walled space beyond (89893d3f);
  retro: the cardia while the endoscopist turns round the shaft (16963978), in video order: the twist picks the frame.
Each time window is split into equal buckets and the sharpest frame of each is kept.
Run after endolab-pharynx-frames.py (that script truncates og.json from the pharynx frames on). Re-running replaces
the earlier frames from this script.

Usage: python3 scripts/endolab-pylorus-retro-frames.py <labeled-videos dir> <6fac5186 pylorus jpg>
"""
import io, json, os, shutil, subprocess, sys
from PIL import Image, ImageFilter, ImageStat

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "endolab")
FFMPEG = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
LM = "upper-gi-tract/anatomical-landmarks/"
HD = (190, 65, 1080, 955)      # clean square inside the octagon of the 1280x1024 videos
SD = (152, 78, 580, 506)       # the same for the 720x576 video
ANTRUM = (LM + "pylorus/f8b700d2-838f-4bd8-9a23-413ce1863664.avi", HD)
PASS = (LM + "pylorus/89893d3f-d452-4e1b-9b70-556d65ac4d03.avi", SD)
RETRO = (LM + "retroflex-stomach/16963978-a8e4-4769-a5de-b7585c7323a5.avi", HD)
# (segment, source, from s, to s, frames, lumen centre at the start and end of the window or None)
PLAN = [
    ("antrum", ANTRUM, 41.0, 41.6, 4, ((0.50, 0.25), (0.57, 0.23))),
    ("antrum", "still", 0, 0, 11, None),
    ("pylorus", PASS, 13.3, 13.9, 5, ((0.74, 0.32), (0.58, 0.34))),
    ("bulb", PASS, 14.0, 20.4, 16, None),
    ("retro", RETRO, 5.6, 13.6, 40, None),
]
STILL_BASE, PYL = (220, 90, 1130, 1000), (826, 515)   # square in the octagon and the opening, source pixels
MINE = ("antrum", "pylorus", "bulb", "retro")


def grab(src, crop, t0, t1, n):
    """n sharpest-in-bucket frames, in video order, as (time, image)."""
    fps, size = 25, crop[2] - crop[0]
    raw = subprocess.run([FFMPEG, "-nostdin", "-v", "error", "-ss", str(t0), "-i", src, "-t", str(t1 - t0), "-vf",
                          "fps=%d,crop=%d:%d:%d:%d" % (fps, size, size, crop[0], crop[1]),
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    ims = [Image.frombytes("RGB", (size, size), raw[i:i + size * size * 3]) for i in range(0, len(raw) - size * size * 3 + 1, size * size * 3)]
    assert len(ims) >= n, (src, len(ims), n)
    sharp = [ImageStat.Stat(im.convert("L").resize((384, 384)).filter(ImageFilter.FIND_EDGES)).var[0] for im in ims]
    for k in range(n):
        i = max(range(k * len(ims) // n, (k + 1) * len(ims) // n), key=lambda j: sharp[j])
        yield t0 + i / fps, ims[i]


def closing(path, n):
    """The still, zoomed from the whole view to close on the opening."""
    im = Image.open(path).convert("RGB")
    assert im.size == (1349, 1071), im.size
    bx0, by0, bx1, by1 = STILL_BASE
    for k in range(n):
        t = k / (n - 1); side = (bx1 - bx0) / (1 + 1.8 * t ** 1.4); a = t ** 0.8
        x0 = min(max((bx0 + bx1) / 2 * (1 - a) + PYL[0] * a - side / 2, bx0), bx1 - side)
        y0 = min(max((by0 + by1) / 2 * (1 - a) + PYL[1] * a - side / 2, by0), by1 - side)
        yield k, im.crop(tuple(round(v) for v in (x0, y0, x0 + side, y0 + side))), ((PYL[0] - x0) / side, (PYL[1] - y0) / side)


def main(videos, still):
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
    for seg, src, t0, t1, n, lum in PLAN:
        if src == "still":
            got = [("6fac5186-de95-42bd-b13e-ff7c240a8422", t, im, c) for t, im, c in closing(still, n)]
        else:
            vid = os.path.basename(src[0])[:-4]
            got = [(vid, round(t, 2), im, lum and tuple(a + (b - a) * (t - t0) / (t1 - t0) for a, b in zip(*lum)))
                   for t, im in grab(os.path.join(videos, src[0]), src[1], t0, t1, n)]
        first = len(d["frames"])
        for k, (vid, t, im, c) in enumerate(got):
            im.resize((384, 384), Image.LANCZOS).save(os.path.join(OUT, "og-%03d.jpg" % (first + k)), quality=80)
            f = {"video": vid, "t": t, "lumen": bool(c), "clear": True}
            if c:
                assert 0 < c[0] < 1 and 0 < c[1] < 1, c
                f["cx"], f["cy"] = round(c[0], 4), round(c[1], 4)
            d["frames"].append(f)
        d["segments"][seg] = [d["segments"].get(seg, [first])[0], len(d["frames"]) - 1]
    json.dump(d, open(jp, "w"), separators=(",", ":"))
    print({s: d["segments"][s] for s in MINE})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
