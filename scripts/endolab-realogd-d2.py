#!/usr/bin/env python3
"""Append real second-part-of-duodenum (D2) frames to the shipped OGD frame list, leaving og-000..238 untouched.

HyperKvasir labelled videos, CC BY 4.0. Scores frames with endolab-realogd.py's own scorer and sharpness scale.
Usage: python3 scripts/endolab-realogd-d2.py            (writes og-NNN.jpg after the last frame + og.json "d2")
"""
import importlib.util, json, math, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("realogd", HERE / "endolab-realogd.py")
R = importlib.util.module_from_spec(spec); spec.loader.exec_module(R)

RAW = Path(".claude-tmp/og-raw")
OUT = Path("assets/endolab")
CROP = (190, 65, 1080, 955)   # same clean square inside the octagon as the 1280x1024 videos already used
# (video id, folder, t_start, t_end, frames wanted): looking down D2, Kerckring folds and bile, picked by eye.
PLAN = [
    ("654acacf-82cb-4b1a-aca0-f045ccfe30a0", "quality-of-mucosal-views/optimal-view", 9.0, 13.8, 14),
    ("654acacf-82cb-4b1a-aca0-f045ccfe30a0", "quality-of-mucosal-views/optimal-view", 17.2, 18.4, 4),   # 14-17 s: red-out
    ("f8b700d2-838f-4bd8-9a23-413ce1863664", "anatomical-landmarks/pylorus", 25.0, 33.0, 16),
]


def main():
    og = json.load(open(OUT / "og.json"))
    if "d2" in og["segments"]:
        sys.exit("og.json already has a d2 segment")
    norm = json.load(open(".claude-tmp/og-scores.json"))["lap_norm"]
    lo, hi = math.log1p(norm["min"]), math.log1p(norm["p99"])
    R._init_worker(R._EVAL_SIZE)
    base = len(og["frames"]); added = []
    for vid, rel, ta, tb, want in PLAN:
        sub = RAW / vid; sub.mkdir(parents=True, exist_ok=True)
        if not any(sub.glob("f_*.jpg")):
            x0, y0, x1, y1 = CROP
            subprocess.run([R.FFMPEG, "-nostdin", "-y", "-i", str(R.DEFAULT_VIDEO_ROOT / "upper-gi-tract" / rel / f"{vid}.avi"),
                            "-vf", f"fps=10,crop={x1-x0}:{y1-y0}:{x0}:{y0}", "-q:v", "2", str(sub / "f_%05d.jpg")],
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        items = []
        for f in sorted(sub.glob("f_*.jpg")):
            r = R._score_file((vid, int(f.stem.split("_")[1]), str(f)))
            if not (ta - 1e-6 <= r["t"] <= tb + 1e-6):
                continue
            r["sharp"] = max(0.0, min(1.0, (math.log1p(r["raw_lap"]) - lo) / max(1e-6, hi - lo)))
            r["path"] = f
            items.append(r)
        n = len(items)
        for k in range(want):   # one frame per equal time bucket: the sharpest with a lumen, red-out frames skipped
            b = [x for x in items[k * n // want:(k + 1) * n // want] if x["inside"] and x["redout"] < 0.2]
            if not b:
                continue
            best = max(b, key=lambda x: (x["cx"] is not None, x["sharp"]))
            added.append((vid, best))
    for i, (vid, r) in enumerate(added):
        R._export_frame((str(r["path"]), str(OUT / f"og-{base + i:03d}.jpg"), 384, 70))
        og["frames"].append({"video": vid, "t": r["t"], "cx": r["cx"], "cy": r["cy"], "lumen": r["cx"] is not None,
                             "clear": True, "sharp": round(r["sharp"], 4), "lum": r["lum"]})
    og["segments"]["d2"] = [base, base + len(added) - 1]
    json.dump(og, open(OUT / "og.json", "w"), separators=(",", ":"))
    print(f"added {len(added)} D2 frames: og-{base:03d}..og-{base + len(added) - 1:03d}")


if __name__ == "__main__":
    main()
