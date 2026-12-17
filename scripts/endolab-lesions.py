#!/usr/bin/env python3
"""Extract, inspect, mark, and ship real lesion approach clips for Endoscopy Lab.

Uses python3, numpy, Pillow, and /opt/homebrew/bin/ffmpeg (no cv2).

Usage:
    python3 scripts/endolab-lesions.py extract
    python3 scripts/endolab-lesions.py score
    python3 scripts/endolab-lesions.py sheets
    python3 scripts/endolab-lesions.py build
    python3 scripts/endolab-lesions.py check
"""
from __future__ import annotations
import argparse
import json
import math
import os
import subprocess
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FFMPEG = "/opt/homebrew/bin/ffmpeg"
OESOPH_SRC = Path("/Volumes/WD BLACK SN7100 1TB Media/stewardmd/oesophagitis-src")
HK_VID_SRC = Path("/Volumes/WD BLACK SN7100 1TB Media/stewardmd/hyperkvasir-videos/labeled-videos/upper-gi-tract")
HK_EA_SRC = Path("/Users/mkk/Downloads/Approved Images for Reuse/mh9sj-osfstorage-labeled-images-archive/upper-gi-tract/pathological-findings/esophagitis-a")

DEFAULT_RAW_DIR = Path(".claude-tmp/lx-raw")
DEFAULT_SCORES = Path(".claude-tmp/lx-scores.json")
OUT_DIR = Path("assets/endolab")
TMP_DIR = Path(".claude-tmp")

_EVAL_SIZE = 384
_WORKER_ROI = None

# Candidate video sources and verified clean square crop boxes (x0, y0, x1, y1),
# excluding all captions, logos, timers, blue squares, and corner metadata.
VIDEO_SOURCES = {
    "la-B": {
        "path": OESOPH_SRC / "B1/23227872-845167a1-pmcvs_normal.mp4",
        "crop": (142, 2, 498, 358),
        "fps": 10,
        "max_sec": 236.0,
        "windows": [(218.8, 221.2), (231.3, 235.4)],
    },
    "la-C": {
        "path": OESOPH_SRC / "C1/26162188-ada96a30-pmcvs_normal.mp4",
        "crop": (140, 2, 400, 262),
        "fps": 10,
        "max_sec": 40.5,
        "windows": [(30.3, 40.2)],
    },
    "la-D": {
        "path": HK_VID_SRC / "pathological-findings/esophagitis/cedf4c7b-4f47-4ac8-a576-e7faa968b1b0.avi",
        "crop": (598, 8, 1660, 1070),
        "fps": 10,
        "max_sec": 8.0,
        "windows": [(0.0, 4.9), (5.5, 7.7)],
    },
    "f-Ia-2627": {
        "path": OESOPH_SRC / "F1/26273843-8fa7715c-pmcvs_normal.mp4",
        "crop": (210, 5, 456, 251),
        "fps": 10,
        "max_sec": 53.2,
        "windows": [(45.8, 53.0)],
    },
    "f-Ia-2611": {
        "path": OESOPH_SRC / "F1/26114903-0442b10d-pmcvs_normal.mp4",
        "crop": (180, 84, 408, 312),
        "fps": 5,
        "max_sec": 54.0,
        "windows": [(28.4, 53.6)],
    },
    "f-Ib": {
        "path": HK_VID_SRC / "pathological-findings/ulcer/15c365ca-a3c1-465b-949a-d2262a086f81.avi",
        "crop": (190, 65, 1080, 955),
        "fps": 25,
        "max_sec": 4.2,
        "windows": [(0.0, 4.0)],
    },
    "f-IIa-e1ab": {
        "path": HK_VID_SRC / "pathological-findings/ulcer/e1ab1778-8537-4537-9c1e-3b59f3823c33.avi",
        "crop": (190, 65, 1080, 955),
        "fps": 10,
        "max_sec": 15.0,
        "windows": [(2.0, 9.2), (10.6, 14.8)],
    },
    "f-IIa-53eb": {
        "path": HK_VID_SRC / "pathological-findings/ulcer/53eb5f01-b575-4aba-95f2-14161cb69146.avi",
        "crop": (190, 65, 1080, 955),
        "fps": 10,
        "max_sec": 5.5,
        "windows": [(0.0, 5.2)],
    },
}


def _box_blur_2d(arr: np.ndarray, radius: int) -> np.ndarray:
    """Separable 2D box blur with edge clamping using cumulative sums."""
    k = 2 * radius + 1
    p0 = np.pad(arr, ((radius, radius), (0, 0)), mode="edge")
    c0 = np.vstack([
        np.zeros((1, arr.shape[1]), dtype=np.float32),
        np.cumsum(p0, axis=0, dtype=np.float32),
    ])
    v = (c0[k:] - c0[:-k]) / k
    p1 = np.pad(v, ((0, 0), (radius, radius)), mode="edge")
    c1 = np.hstack([
        np.zeros((arr.shape[0], 1), dtype=np.float32),
        np.cumsum(p1, axis=1, dtype=np.float32),
    ])
    return (c1[:, k:] - c1[:, :-k]) / k


def _make_inner_roi(side: int) -> np.ndarray:
    yy, xx = np.ogrid[:side, :side]
    r_inner = 0.455 * side
    return ((xx - side * 0.5) ** 2 + (yy - side * 0.5) ** 2) <= (r_inner ** 2)


def _init_worker(eval_size: int) -> None:
    global _WORKER_ROI
    _WORKER_ROI = _make_inner_roi(eval_size)


def _in_windows(t: float, windows: list[tuple[float, float]]) -> bool:
    return any(lo - 1e-6 <= t <= hi + 1e-6 for lo, hi in windows)


def score_image_lumen_sharp(im: Image.Image) -> dict:
    """Compute sharpness, glare, red-out, and lumen centre on a square RGB image."""
    if im.size != (_EVAL_SIZE, _EVAL_SIZE):
        im = im.resize((_EVAL_SIZE, _EVAL_SIZE), Image.Resampling.BILINEAR)
    arr = np.asarray(im, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum_map = 0.299 * r + 0.587 * g + 0.114 * b

    active = np.ones((_EVAL_SIZE, _EVAL_SIZE), dtype=bool)
    active[:2, :] = False
    active[-2:, :] = False
    active[:, :2] = False
    active[:, -2:] = False
    inner_roi = _WORKER_ROI if _WORKER_ROI is not None else _make_inner_roi(_EVAL_SIZE)

    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = (maxc - minc) / (maxc + 1.0)
    lit = active & (maxc > 30.0)
    lit_nw = lit & (minc < 200.0)
    rd_nw = float(((r - 0.5 * (g + b)) / (r + g + b + 1.0))[lit_nw].mean()) if lit_nw.any() else 0.0
    white_frac = float((minc[active] > 205.0).mean())

    lb = _box_blur_2d(lum_map, 4)
    l2b = _box_blur_2d(lum_map * lum_map, 4)
    lvar = np.maximum(0.0, l2b - lb * lb)
    ro_px = (r > 120.0) & (r > 2.0 * g) & (sat > 0.78) & (lvar < 30.0)
    redout = float(ro_px[active].mean())

    gc = np.minimum(g, 235.0)
    lap = (
        -4.0 * gc[1:-1, 1:-1]
        + gc[:-2, 1:-1]
        + gc[2:, 1:-1]
        + gc[1:-1, :-2]
        + gc[1:-1, 2:]
    )
    lap_var = float(lap.var())
    lum = float(lum_map[active].mean() / 255.0)

    med_inner = float(np.median(lum_map[inner_roi]))
    lum_fill = np.where(inner_roi, lum_map, med_inner)
    lum_b = np.asarray(
        Image.fromarray(np.clip(lum_fill, 0.0, 255.0).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(6)
        ),
        dtype=np.float32,
    )
    thresh = float(np.percentile(lum_b[inner_roi], 6.0))
    dark = inner_roi & (lum_b <= thresh)
    ys, xs = np.where(dark)

    cx = None
    cy = None
    if redout < 0.45 and len(xs) > 0:
        dark_mean = float(lum_b[dark].mean())
        mx_x = float(xs.mean())
        my_y = float(ys.mean())
        r_disc = math.sqrt(len(xs) / math.pi)
        rms = math.sqrt(float(np.mean((xs - mx_x) ** 2 + (ys - my_y) ** 2)))
        comp = (r_disc / rms) if rms > 0.0 else 0.0
        contrast_diff = med_inner - dark_mean
        contrast_ratio = dark_mean / (med_inner + 1e-5)
        if comp >= 0.60 and contrast_diff >= 22.0 and contrast_ratio <= 0.78:
            cx = round(mx_x / _EVAL_SIZE, 4)
            cy = round(my_y / _EVAL_SIZE, 4)

    return {
        "redout": round(redout, 4),
        "raw_lap": lap_var,
        "lum": round(lum, 4),
        "rd_nw": round(rd_nw, 4),
        "white": round(white_frac, 4),
        "cx": cx,
        "cy": cy,
    }


def _score_file(task: tuple[str, int, float, str]) -> dict:
    src_key, idx, t_sec, fpath_str = task
    im = Image.open(fpath_str).convert("RGB")
    res = score_image_lumen_sharp(im)
    res["source"] = src_key
    res["f"] = idx
    res["t"] = t_sec
    return res


def cmd_extract(args) -> None:
    """Sequentially decode candidate videos, crop cleanly, and keep target time windows."""
    raw_dir = Path(args.raw_dir)
    raw_dir.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    keys = args.keys or list(VIDEO_SOURCES.keys())
    for key in keys:
        spec = VIDEO_SOURCES[key]
        src = spec["path"]
        if not src.exists():
            raise FileNotFoundError(f"Missing video: {src}")
        out_sub = raw_dir / key
        if out_sub.exists() and any(out_sub.glob("f_*.jpg")) and not args.force:
            cnt = len(list(out_sub.glob("f_*.jpg")))
            print(f"Skip {key} (already extracted {cnt} frames)")
            continue
        out_sub.mkdir(parents=True, exist_ok=True)
        for old in out_sub.glob("f_*.jpg"):
            old.unlink()

        x0, y0, x1, y1 = spec["crop"]
        w, h = x1 - x0, y1 - y0
        fps = spec["fps"]
        cmd = [
            FFMPEG, "-y", "-i", str(src),
            "-t", str(spec["max_sec"]),
            "-vf", f"fps={fps},crop={w}:{h}:{x0}:{y0}",
            "-q:v", "2",
            str(out_sub / "tmp_%05d.jpg"),
        ]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)

        kept = 0
        for f in sorted(out_sub.glob("tmp_*.jpg")):
            idx = int(f.stem.split("_")[1])
            t_sec = round((idx - 1) / fps, 3)
            if _in_windows(t_sec, spec["windows"]):
                f.rename(out_sub / f"f_{idx:05d}.jpg")
                kept += 1
            else:
                f.unlink()
        print(f"Extracted {key} -> {kept} windowed frames (fps={fps}, crop={w}x{h}+{x0}+{y0})")

    print(f"Extraction finished in {time.time() - t0:.1f}s")


def cmd_score(args) -> None:
    """Score all windowed candidate frames."""
    raw_dir = Path(args.raw_dir)
    out_path = Path(args.scores)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    tasks = []
    for key, spec in VIDEO_SOURCES.items():
        sub = raw_dir / key
        if not sub.exists():
            continue
        fps = spec["fps"]
        for f in sorted(sub.glob("f_*.jpg")):
            idx = int(f.stem.split("_")[1])
            t_sec = round((idx - 1) / fps, 3)
            tasks.append((key, idx, t_sec, str(f)))

    workers = args.workers or min(8, os.cpu_count() or 4)
    with ProcessPoolExecutor(
        max_workers=workers,
        initializer=_init_worker,
        initargs=(_EVAL_SIZE,),
    ) as pool:
        raw_results = list(pool.map(_score_file, tasks, chunksize=20))

    by_src: dict[str, list[dict]] = {k: [] for k in VIDEO_SOURCES}
    for r in raw_results:
        by_src[r["source"]].append(r)

    # Normalise sharpness per source so each video's relative focus is visible
    for key, items in by_src.items():
        if not items:
            continue
        laps = np.array([x["raw_lap"] for x in items], dtype=np.float64)
        lmin = float(np.min(laps))
        lp95 = float(np.percentile(laps, 95.0))
        denom = max(1e-6, math.log1p(lp95) - math.log1p(lmin))
        out_items = []
        for x in items:
            sharp = max(0.0, min(1.0, (math.log1p(x["raw_lap"]) - math.log1p(lmin)) / denom))
            clear = bool(
                x["white"] < 0.25
                and x["lum"] >= 0.07
                and sharp >= 0.15
            )
            out_items.append({
                "f": x["f"],
                "t": x["t"],
                "sharp": round(sharp, 4),
                "lum": x["lum"],
                "white": x["white"],
                "redout": x["redout"],
                "cx": x["cx"],
                "cy": x["cy"],
                "lumen": x["cx"] is not None,
                "clear": clear,
            })
        by_src[key] = out_items

    with open(out_path, "w") as fh:
        json.dump({"eval_size": _EVAL_SIZE, "sources": by_src}, fh, indent=1)
    print(f"Scored {len(raw_results)} frames in {time.time() - t0:.1f}s -> {out_path}")


def cmd_sheets(args) -> None:
    """Render candidate contact sheets for every extracted video source."""
    raw_dir = Path(args.raw_dir)
    with open(args.scores) as fh:
        sc_data = json.load(fh)

    font = ImageFont.load_default(size=12)
    cols = args.cols
    tile = args.tile_size
    lh = 20
    pad = 3

    for key, items in sc_data["sources"].items():
        if not items:
            continue
        rows = math.ceil(len(items) / cols)
        sheet = Image.new("RGB", (cols * (tile + pad) + pad, rows * (tile + lh + pad) + pad), (18, 18, 22))
        draw = ImageDraw.Draw(sheet)

        for k, entry in enumerate(items):
            r, c = k // cols, k % cols
            x0, y0 = pad + c * (tile + pad), pad + r * (tile + lh + pad)
            fpath = raw_dir / key / f"f_{entry['f']:05d}.jpg"
            im = Image.open(fpath).resize((tile, tile), Image.Resampling.BILINEAR)
            sheet.paste(im, (x0, y0))
            if entry["lumen"]:
                lx = x0 + int(entry["cx"] * tile)
                ly = y0 + int(entry["cy"] * tile)
                draw.ellipse((lx - 4, ly - 4, lx + 4, ly + 4), outline=(0, 230, 255), width=2)
            col = (235, 240, 245) if entry["clear"] else (255, 120, 120)
            draw.rectangle((x0, y0 + tile, x0 + tile - 1, y0 + tile + lh - 1), fill=(28, 30, 36))
            draw.text((x0 + 3, y0 + tile + 3), f"f{entry['f']:04d} {entry['t']:.2f}s s{entry['sharp']:.2f}", fill=col, font=font)

        out_path = TMP_DIR / f"lx-cand-{key}.jpg"
        sheet.save(out_path, "JPEG", quality=86)
        print(f"Wrote {out_path} ({len(items)} tiles)")


_OUT_SIZE = 384
_MAX_UPSCALE = 1.6
_JPEG_QUALITY = 72
_MAX_FRAME_BYTES = 40 * 1024

# Verified LA grade A stills (1349x1071, zero corner text, zero green box overlay).
# Each entry: filename, clean square crop, lesion (x, y, r) and lumen (cx, cy) in
# 0..1 coordinates of the clean square crop, and number of push-in frames.
LA_A_STILLS = [
    {
        "file": "20bd67e4-a6c8-4a74-b444-7eaebfe25c2d.jpg",
        "crop": (139, 0, 1210, 1071),
        "les": (0.54, 0.43),
        "r": 0.075,
        "lumen": (0.40, 0.54),
        "n": 8,
        "zoom_step": 0.955,
    },
    {
        "file": "b4679a04-c473-4151-bab8-cb7315e67783.jpg",
        "crop": (139, 0, 1210, 1071),
        "les": (0.57, 0.27),
        "r": 0.065,
        "lumen": (0.48, 0.53),
        "n": 8,
        "zoom_step": 0.955,
    },
    {
        "file": "d406f6aa-b65a-4e3b-906d-7d6109f2e37a.jpg",
        "crop": (139, 0, 1210, 1071),
        "les": (0.55, 0.23),
        "r": 0.085,
        "lumen": (0.38, 0.50),
        "n": 8,
        "zoom_step": 0.955,
    },
]

# Keyframed lesion & lumen marks for LA video clips.
# Each segment lists (frame_idx, les_x, les_y, r, cx, cy); intermediate frames
# in the contiguous frame list are linearly interpolated and visually verified.
LA_VIDEO_PLANS = {
    "la-B": {
        "src": "PMC11147669 (B1)",
        "raw_key": "la-B",
        "still": False,
        "segments": [
            {
                "frames": [f for f in range(2316, 2331) if f != 2325],
                "knots": [
                    (2316, 0.59, 0.24, 0.105, 0.29, 0.46),
                    (2320, 0.60, 0.24, 0.115, 0.25, 0.65),
                    (2324, 0.61, 0.25, 0.125, 0.29, 0.71),
                    (2328, 0.63, 0.27, 0.135, 0.41, 0.67),
                    (2330, 0.63, 0.27, 0.140, 0.44, 0.66),
                ],
            },
            {
                "frames": list(range(2346, 2356)),
                "knots": [
                    (2346, 0.59, 0.30, 0.150, 0.50, 0.69),
                    (2350, 0.60, 0.31, 0.155, 0.50, 0.70),
                    (2355, 0.60, 0.31, 0.160, 0.50, 0.73),
                ],
            },
        ],
    },
    "la-D": {
        "src": "HyperKvasir cedf4c7b",
        "raw_key": "la-D",
        "still": False,
        "segments": [
            {
                "frames": list(range(25, 41)) + list(range(42, 46)),
                "knots": [
                    (25, 0.52, 0.22, 0.110, 0.59, 0.65),
                    (29, 0.53, 0.23, 0.120, 0.56, 0.63),
                    (33, 0.53, 0.24, 0.130, 0.50, 0.64),
                    (37, 0.53, 0.26, 0.140, 0.43, 0.61),
                    (40, 0.53, 0.27, 0.150, 0.40, 0.59),
                    (43, 0.55, 0.27, 0.150, 0.35, 0.55),
                    (45, 0.57, 0.27, 0.150, 0.37, 0.49),
                ],
            },
            {
                "frames": [48, 49, 50],
                "knots": [
                    (48, 0.58, 0.42, 0.160, 0.32, 0.50),
                    (50, 0.58, 0.43, 0.160, 0.33, 0.49),
                ],
            },
            {
                "frames": list(range(57, 64)),
                "knots": [
                    (57, 0.65, 0.50, 0.170, 0.42, 0.45),
                    (60, 0.65, 0.48, 0.180, 0.38, 0.42),
                    (63, 0.63, 0.40, 0.185, 0.52, 0.31),
                ],
            },
        ],
    },
}

# la-C holds a static image across 30.5-40.0s (sharpest at 36.4-40.0s); apply a
# gentle push-in across 260->240 px (1.48x->1.60x, strictly <= 1.6x) using crisp frames.
LA_C_PLAN = {
    "src": "PMC12202123 (C1)",
    "raw_key": "la-C",
    "frames": [365, 368, 371, 374, 377, 380, 383, 386, 389, 392, 395, 398, 400, 402],
    "les": (0.46, 0.28),
    "r": 0.15,
    "lumen": (0.635, 0.47),
    "zoom_end": 240.0 / 260.0,
}

# Forrest ulcer video plans:
# - f-Ia uses F1/26273843 (246x246, 1.56x) alone; F1/26114903 is excluded because
#   clearing its top caption strip leaves 228x228 (1.68x > 1.6x limit).
# - f-Ib and f-IIa combine clean contiguous HyperKvasir video frames (890x890)
#   with a gentle push-in so the approach is smooth far-to-near with zero upscaling.
FORREST_VIDEO_PLANS = {
    "f-Ia": {
        "src": "PMC12263303 (F1-26273843)",
        "raw_key": "f-Ia-2627",
        "still": False,
        "segments": [
            {
                "frames": list(range(459, 467)),
                "knots": [
                    (459, 0.45, 0.69, 0.130, 0.38, 0.30),
                    (463, 0.49, 0.67, 0.135, 0.38, 0.30),
                    (466, 0.50, 0.65, 0.140, 0.40, 0.31),
                ],
            },
            {
                "frames": list(range(470, 473)),
                "knots": [
                    (470, 0.52, 0.63, 0.145, 0.40, 0.32),
                    (472, 0.52, 0.62, 0.150, 0.40, 0.33),
                ],
            },
            {
                "frames": list(range(474, 482)),
                "knots": [
                    (474, 0.53, 0.61, 0.150, 0.39, 0.34),
                    (478, 0.54, 0.60, 0.155, 0.38, 0.35),
                    (481, 0.55, 0.59, 0.160, 0.38, 0.36),
                ],
            },
            {
                "frames": list(range(484, 493)),
                "knots": [
                    (484, 0.55, 0.59, 0.160, 0.37, 0.37),
                    (488, 0.55, 0.58, 0.165, 0.37, 0.38),
                    (492, 0.56, 0.58, 0.170, 0.36, 0.38),
                ],
            },
        ],
    },
}

FORREST_PUSH_VIDEO_PLANS = {
    "f-Ib": {
        "src": "HyperKvasir 15c365ca",
        "raw_key": "f-Ib",
        "frames": [78, 79, 80, 82, 83, 84, 85, 87, 88, 89, 90, 92, 93, 94, 95],
        "knots": [
            (78, 0.52, 0.43, 0.170, None, None),
            (85, 0.53, 0.43, 0.170, None, None),
            (95, 0.54, 0.42, 0.170, None, None),
        ],
        "zoom_end": 0.82,
        "pull_end": 0.35,
    },
    "f-IIa": {
        "src": "HyperKvasir 53eb5f01",
        "raw_key": "f-IIa-53eb",
        "frames": list(range(17, 29)) + list(range(32, 49)),
        "knots": [
            (17, 0.42, 0.39, 0.145, 0.73, 0.56),
            (23, 0.44, 0.39, 0.150, 0.74, 0.57),
            (28, 0.45, 0.40, 0.155, 0.74, 0.57),
            (32, 0.46, 0.41, 0.155, 0.72, 0.58),
            (40, 0.46, 0.42, 0.160, 0.71, 0.59),
            (48, 0.46, 0.43, 0.165, 0.71, 0.58),
        ],
        "zoom_end": 0.84,
        "pull_end": 0.25,
    },
}

# Forrest still push-in plans. Crops strictly exclude all arrows, stars, and captions.
FORREST_STILL_PLANS = {
    "f-IIb": {
        "src": "PMC12202128 (F2)",
        "path": OESOPH_SRC / "F2/10-1055-a-2610-3096_26114904.jpg",
        "crop": (79, 0, 663, 584),
        "les": (0.54, 0.63),
        "r": 0.19,
        "lumen": None,
        "n": 10,
        "zoom_end": 0.96 ** 9,
        "pull_end": 0.40,
        "drift_amp": (0.010, 0.006),
    },
    "f-IIc": {
        "src": "PMC11767534 (Cureus F3)",
        "path": OESOPH_SRC / "F3/cureus-0016-00000076469-i01.jpg",
        "crop": (52, 4, 318, 270),
        "les": (0.406, 0.737),
        "r": 0.13,
        "lumen": None,
        "n": 8,
        "zoom_end": 240.0 / 266.0,
        "pull_end": 0.45,
        "drift_amp": (0.008, 0.005),
    },
    "f-III": {
        "src": "PMC11767534 (Cureus F3)",
        "path": OESOPH_SRC / "F3/cureus-0016-00000076469-i01.jpg",
        "crop": (225, 190, 488, 453),
        "les": (0.384, 0.144),
        "r": 0.145,
        "lumen": None,
        "n": 8,
        "zoom_end": 240.0 / 263.0,
        "pull_end": 0.45,
        "drift_amp": (0.008, 0.005),
    },
}

def _crop_and_remap(
    im: Image.Image,
    les: tuple[float, float],
    r: float,
    lumen: tuple[float, float] | None,
    scale: float,
    pull: float,
    drift_x: float,
    drift_y: float,
) -> tuple[Image.Image, dict] | None:
    """Crop a square region inside `im` (already cropped to its clean square),
    never upscaling past _MAX_UPSCALE, and remap les/r/lumen into 0..1 of output."""
    s0 = im.width
    if im.height != s0:
        raise ValueError(f"Expected square image, got {im.size}")
    min_side = math.ceil(_OUT_SIZE / _MAX_UPSCALE)
    side = int(round(s0 * scale))
    if side < min_side:
        return None

    lx, ly = les
    cx_norm = 0.5 + (lx - 0.5) * pull + drift_x
    cy_norm = 0.5 + (ly - 0.5) * pull + drift_y

    half = side / (2.0 * s0)
    cx_norm = max(half, min(1.0 - half, cx_norm))
    cy_norm = max(half, min(1.0 - half, cy_norm))

    x0 = int(round((cx_norm - half) * s0))
    y0 = int(round((cy_norm - half) * s0))
    x0 = max(0, min(s0 - side, x0))
    y0 = max(0, min(s0 - side, y0))

    cropped = im.crop((x0, y0, x0 + side, y0 + side))
    out_im = cropped.resize((_OUT_SIZE, _OUT_SIZE), Image.Resampling.LANCZOS)

    x0_n = x0 / s0
    y0_n = y0 / s0
    s_n = side / s0
    new_lx = round((lx - x0_n) / s_n, 4)
    new_ly = round((ly - y0_n) / s_n, 4)
    new_r = round(r / s_n, 4)

    if lumen is not None:
        new_cx = round((lumen[0] - x0_n) / s_n, 4)
        new_cy = round((lumen[1] - y0_n) / s_n, 4)
        has_lumen = 0.02 <= new_cx <= 0.98 and 0.02 <= new_cy <= 0.98
    else:
        new_cx, new_cy, has_lumen = None, None, False

    return out_im, {
        "les": [new_lx, new_ly],
        "r": new_r,
        "lumen": bool(has_lumen),
        "cx": new_cx if has_lumen else None,
        "cy": new_cy if has_lumen else None,
        "clear": True,
        "upscale": round(_OUT_SIZE / side, 3),
    }


def _interp_opt(av: float | None, bv: float | None, t: float) -> float | None:
    if av is None or bv is None:
        return None
    return av + (bv - av) * t


def _interpolate_knots(frames: list[int], knots: list[tuple]) -> dict[int, tuple]:
    """Linearly interpolate (lx, ly, r, cx, cy) across sorted frame knots."""
    ks = sorted(knots, key=lambda k: k[0])
    out = {}
    for f in frames:
        if f <= ks[0][0]:
            out[f] = ks[0][1:]
        elif f >= ks[-1][0]:
            out[f] = ks[-1][1:]
        else:
            for a, b in zip(ks[:-1], ks[1:]):
                if a[0] <= f <= b[0]:
                    t = (f - a[0]) / max(1, b[0] - a[0])
                    out[f] = tuple(_interp_opt(av, bv, t) for av, bv in zip(a[1:], b[1:]))
                    break
    return out


def _fill_scope_corners(im: Image.Image) -> Image.Image:
    """Paint the scope's black octagon corners with the nearby mucosa, so a rotated frame shows no hard edge."""
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    h, w = a.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    # Corner zones only (outside a centred circle), and only where the pixel is near black.
    far = ((xx - w * 0.5) ** 2 + (yy - h * 0.5) ** 2) > (0.44 * min(h, w)) ** 2
    hole = far & (a.mean(axis=2) < 40)
    if not hole.any():
        return im
    hole = far & (_box_blur_2d(hole.astype(np.float32), 3) > 0)  # take the dark anti-aliased rim too
    known = (~hole).astype(np.float32)
    out = a.copy()
    for r in (4, 10, 24, 60):  # normalised blur at growing radii fills from the edge inward
        k = _box_blur_2d(known, r)
        for c in range(3):
            v = _box_blur_2d(a[:, :, c] * known, r) / np.maximum(k, 1e-3)
            out[:, :, c] = np.where(hole & (k > 0.02), v, out[:, :, c])
        known = np.maximum(known, (k > 0.02).astype(np.float32) * hole)
        a = out.copy()
    # Feather the seam: soften the filled area's border by mixing a light blur.
    soft = np.stack([_box_blur_2d(out[:, :, c], 3) for c in range(3)], axis=2)
    m = _box_blur_2d(hole.astype(np.float32), 6)[:, :, None]
    out = out * (1 - m) + soft * m
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def _save_shipped_frame(im: Image.Image, out_path: Path) -> int:
    im = _fill_scope_corners(im)
    if im.size != (_OUT_SIZE, _OUT_SIZE):
        im = im.resize((_OUT_SIZE, _OUT_SIZE), Image.Resampling.LANCZOS)
    im.save(out_path, "JPEG", quality=_JPEG_QUALITY, progressive=True, optimize=True)
    sz = out_path.stat().st_size
    if sz > _MAX_FRAME_BYTES:
        raise ValueError(f"{out_path.name} is {sz} B (> {_MAX_FRAME_BYTES} B limit)")
    return sz


def _render_mark_sheet(key: str, frame_records: list[dict], out_dir: Path) -> Path:
    """Render .claude-tmp/lx-marks-<key>.jpg with lesion circle and lumen dot on every frame."""
    cols = 6
    tile = 240
    lh = 22
    pad = 4
    rows = math.ceil(len(frame_records) / cols)
    sheet = Image.new("RGB", (cols * (tile + pad) + pad, rows * (tile + lh + pad) + pad), (18, 18, 22))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=12)

    for idx, rec in enumerate(frame_records):
        fpath = out_dir / f"lx-{key}-{idx:02d}.jpg"
        im = Image.open(fpath).convert("RGB").resize((tile, tile), Image.Resampling.BILINEAR)
        r_idx, c_idx = idx // cols, idx % cols
        x0 = pad + c_idx * (tile + pad)
        y0 = pad + r_idx * (tile + lh + pad)
        sheet.paste(im, (x0, y0))

        lx = x0 + rec["les"][0] * tile
        ly = y0 + rec["les"][1] * tile
        rad = rec["r"] * tile

        if rec.get("lumen") and rec.get("cx") is not None and rec.get("cy") is not None:
            cx = x0 + rec["cx"] * tile
            cy = y0 + rec["cy"] * tile
            draw.line((cx, cy, lx, ly), fill=(0, 220, 255), width=1)
            draw.ellipse((cx - 4, cy - 4, cx + 4, cy + 4), outline=(0, 230, 255), width=2)

        draw.ellipse((lx - rad, ly - rad, lx + rad, ly + rad), outline=(80, 255, 110), width=2)
        draw.ellipse((lx - 2, ly - 2, lx + 2, ly + 2), fill=(255, 240, 60))

        kb = rec.get("_bytes", 0) / 1024.0
        draw.rectangle((x0, y0 + tile, x0 + tile - 1, y0 + tile + lh - 1), fill=(28, 30, 36))
        draw.text((x0 + 4, y0 + tile + 4), f"{idx:02d} {rec.get('_tag', '')} r={rec['r']:.2f} {kb:.1f}K", fill=(235, 240, 245), font=font)

    out_path = TMP_DIR / f"lx-marks-{key}.jpg"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, "JPEG", quality=88)
    return out_path


def _build_la_a(out_dir: Path) -> dict:
    key = "la-A"
    records = []
    idx = 0
    for st_i, spec in enumerate(LA_A_STILLS):
        im_full = Image.open(HK_EA_SRC / spec["file"]).convert("RGB")
        sq = im_full.crop(spec["crop"])
        n = spec["n"]
        for k in range(n):
            scale = spec["zoom_step"] ** k
            pull = 0.28 * (k / max(1, n - 1))
            dx = 0.012 * math.sin(k * 0.7 + st_i * 1.1)
            dy = 0.008 * math.cos(k * 0.6 + st_i * 0.9)
            res = _crop_and_remap(sq, spec["les"], spec["r"], spec["lumen"], scale, pull, dx, dy)
            if res is None:
                break
            out_im, meta = res
            sz = _save_shipped_frame(out_im, out_dir / f"lx-{key}-{idx:02d}.jpg")
            meta["_tag"] = f"s{st_i + 1}.{k}"
            meta["_bytes"] = sz
            records.append(meta)
            idx += 1
    sheet = _render_mark_sheet(key, records, out_dir)
    print(f"Built {key}: {len(records)} frames -> {sheet}")
    return {"src": "HyperKvasir esophagitis-a", "still": True, "frames": records}


def _build_la_c(out_dir: Path, raw_dir: Path) -> dict:
    key = "la-C"
    plan = LA_C_PLAN
    frames = plan["frames"]
    n = len(frames)
    records = []
    for k, fnum in enumerate(frames):
        im = Image.open(raw_dir / plan["raw_key"] / f"f_{fnum:05d}.jpg").convert("RGB")
        t = k / max(1, n - 1)
        scale = 1.0 + (plan["zoom_end"] - 1.0) * t
        pull = 0.35 * t
        dx = 0.006 * math.sin(k * 0.6)
        dy = 0.004 * math.cos(k * 0.5)
        res = _crop_and_remap(im, plan["les"], plan["r"], plan["lumen"], scale, pull, dx, dy)
        if res is None:
            break
        out_im, meta = res
        sz = _save_shipped_frame(out_im, out_dir / f"lx-{key}-{k:02d}.jpg")
        meta["_tag"] = f"f{fnum}"
        meta["_bytes"] = sz
        records.append(meta)
    sheet = _render_mark_sheet(key, records, out_dir)
    print(f"Built {key}: {len(records)} frames -> {sheet}")
    return {"src": plan["src"], "still": False, "frames": records}


def _build_video_clip(key: str, plan: dict, out_dir: Path, raw_dir: Path) -> dict:
    records = []
    idx = 0
    for seg in plan["segments"]:
        interp = _interpolate_knots(seg["frames"], seg["knots"])
        for fnum in seg["frames"]:
            fpath = raw_dir / plan["raw_key"] / f"f_{fnum:05d}.jpg"
            im = Image.open(fpath).convert("RGB")
            lx, ly, r, cx, cy = interp[fnum]
            sz = _save_shipped_frame(im, out_dir / f"lx-{key}-{idx:02d}.jpg")
            has_lumen = cx is not None and cy is not None
            records.append({
                "les": [round(lx, 4), round(ly, 4)],
                "r": round(r, 4),
                "lumen": has_lumen,
                "cx": round(cx, 4) if has_lumen else None,
                "cy": round(cy, 4) if has_lumen else None,
                "clear": True,
                "_tag": f"f{fnum}",
                "_bytes": sz,
            })
            idx += 1
    sheet = _render_mark_sheet(key, records, out_dir)
    print(f"Built {key}: {len(records)} frames -> {sheet}")
    return {"src": plan["src"], "still": plan["still"], "frames": records}


def _build_push_video_clip(key: str, plan: dict, out_dir: Path, raw_dir: Path) -> dict:
    """Build a multi-frame video clip with interpolated marks and gentle progressive push-in."""
    frames = plan["frames"]
    interp = _interpolate_knots(frames, plan["knots"])
    n = len(frames)
    records = []
    for k, fnum in enumerate(frames):
        im = Image.open(raw_dir / plan["raw_key"] / f"f_{fnum:05d}.jpg").convert("RGB")
        lx, ly, r, cx, cy = interp[fnum]
        lumen = (cx, cy) if (cx is not None and cy is not None) else None
        t = k / max(1, n - 1)
        scale = 1.0 + (plan["zoom_end"] - 1.0) * t
        pull = plan["pull_end"] * t
        dx = 0.006 * math.sin(k * 0.5)
        dy = 0.004 * math.cos(k * 0.4)
        res = _crop_and_remap(im, (lx, ly), r, lumen, scale, pull, dx, dy)
        if res is None:
            break
        out_im, meta = res
        sz = _save_shipped_frame(out_im, out_dir / f"lx-{key}-{k:02d}.jpg")
        meta["_tag"] = f"f{fnum}"
        meta["_bytes"] = sz
        records.append(meta)
    sheet = _render_mark_sheet(key, records, out_dir)
    print(f"Built {key}: {len(records)} frames -> {sheet}")
    return {"src": plan["src"], "still": False, "frames": records}


def _build_still_clip(key: str, plan: dict, out_dir: Path) -> dict:
    """Build a gentle push-in clip from a single clean still crop."""
    im_full = Image.open(plan["path"]).convert("RGB")
    sq = im_full.crop(plan["crop"])
    n = plan["n"]
    ax, ay = plan.get("drift_amp", (0.008, 0.005))
    records = []
    for k in range(n):
        t = k / max(1, n - 1)
        scale = 1.0 + (plan["zoom_end"] - 1.0) * t
        pull = plan["pull_end"] * t
        dx = ax * math.sin(k * 0.65)
        dy = ay * math.cos(k * 0.55)
        res = _crop_and_remap(sq, plan["les"], plan["r"], plan["lumen"], scale, pull, dx, dy)
        if res is None:
            break
        out_im, meta = res
        sz = _save_shipped_frame(out_im, out_dir / f"lx-{key}-{k:02d}.jpg")
        meta["_tag"] = f"s.{k}"
        meta["_bytes"] = sz
        records.append(meta)
    sheet = _render_mark_sheet(key, records, out_dir)
    print(f"Built {key}: {len(records)} frames -> {sheet}")
    return {"src": plan["src"], "still": True, "frames": records}


def cmd_build(args) -> None:
    """Export shipped lx-<key>-NN.jpg frames and render .claude-tmp/lx-marks-<key>.jpg."""
    out_dir = Path(args.out_dir)
    raw_dir = Path(args.raw_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    available = [
        "la-A", "la-B", "la-C", "la-D",
        "f-Ia", "f-Ib", "f-IIa", "f-IIb", "f-IIc", "f-III",
    ]
    keys = args.keys or available

    meta_path = TMP_DIR / "lx-clips-meta.json"
    clips_meta = {}
    if meta_path.exists():
        with open(meta_path) as fh:
            clips_meta = json.load(fh)

    for key in keys:
        for old in out_dir.glob(f"lx-{key}-*.jpg"):
            old.unlink()
        if key == "la-A":
            clips_meta[key] = _build_la_a(out_dir)
        elif key == "la-C":
            clips_meta[key] = _build_la_c(out_dir, raw_dir)
        elif key in LA_VIDEO_PLANS:
            clips_meta[key] = _build_video_clip(key, LA_VIDEO_PLANS[key], out_dir, raw_dir)
        elif key in FORREST_VIDEO_PLANS:
            clips_meta[key] = _build_video_clip(key, FORREST_VIDEO_PLANS[key], out_dir, raw_dir)
        elif key in FORREST_PUSH_VIDEO_PLANS:
            clips_meta[key] = _build_push_video_clip(key, FORREST_PUSH_VIDEO_PLANS[key], out_dir, raw_dir)
        elif key in FORREST_STILL_PLANS:
            clips_meta[key] = _build_still_clip(key, FORREST_STILL_PLANS[key], out_dir)
        else:
            raise ValueError(f"Clip plan not yet populated for {key}")

    with open(meta_path, "w") as fh:
        json.dump(clips_meta, fh, indent=1)
    print(f"Saved intermediate clip metadata -> {meta_path}")


_CLIP_ORDER = [
    "la-A", "la-B", "la-C", "la-D",
    "f-Ia", "f-Ib", "f-IIa", "f-IIb", "f-IIc", "f-III",
]


def _clean_frame_record(rec: dict) -> dict:
    """Return the public lx.json frame schema without internal debug keys."""
    has_lumen = bool(rec.get("lumen")) and rec.get("cx") is not None and rec.get("cy") is not None
    return {
        "les": [round(float(rec["les"][0]), 4), round(float(rec["les"][1]), 4)],
        "r": round(float(rec["r"]), 4),
        "lumen": has_lumen,
        "cx": round(float(rec["cx"]), 4) if has_lumen else None,
        "cy": round(float(rec["cy"]), 4) if has_lumen else None,
        "clear": bool(rec.get("clear", True)),
    }


def cmd_check(args) -> None:
    """Write assets/endolab/lx.json from clip metadata, verify every shipped frame, and render lx-shipped.jpg."""
    out_dir = Path(args.out_dir)
    json_path = Path(args.json_out)
    meta_path = Path(args.meta)
    sheet_path = Path(args.sheet)

    if not args.no_write_json:
        with open(meta_path) as fh:
            clips_meta = json.load(fh)
        clips_out = {}
        for key in _CLIP_ORDER:
            if key not in clips_meta:
                continue
            entry = clips_meta[key]
            clips_out[key] = {
                "src": entry["src"],
                "still": bool(entry["still"]),
                "frames": [_clean_frame_record(fr) for fr in entry["frames"]],
            }
        payload = {"licence": "CC BY 4.0", "clips": clips_out}
        with open(json_path, "w") as fh:
            json.dump(payload, fh, separators=(",", ":"))
            fh.write("\n")
        print(f"Wrote {json_path} ({len(clips_out)} clips)")

    with open(json_path) as fh:
        lx = json.load(fh)
    if lx.get("licence") != "CC BY 4.0":
        raise AssertionError(f"Unexpected licence in {json_path}: {lx.get('licence')}")
    clips = lx.get("clips", {})

    expected_files: list[str] = []
    frame_items: list[tuple[str, int, dict]] = []
    for key, clip in clips.items():
        frames = clip.get("frames", [])
        if not frames:
            raise AssertionError(f"Clip {key} has 0 frames")
        for idx, fr in enumerate(frames):
            fname = f"lx-{key}-{idx:02d}.jpg"
            expected_files.append(fname)
            frame_items.append((key, idx, fr))
            lx_pt = fr.get("les")
            if not (isinstance(lx_pt, list) and len(lx_pt) == 2 and 0.0 <= lx_pt[0] <= 1.0 and 0.0 <= lx_pt[1] <= 1.0):
                raise AssertionError(f"Invalid les on {fname}: {lx_pt}")
            if not (isinstance(fr.get("r"), (int, float)) and 0.0 < fr["r"] <= 0.5):
                raise AssertionError(f"Invalid r on {fname}: {fr.get('r')}")
            if fr.get("lumen"):
                if fr.get("cx") is None or fr.get("cy") is None:
                    raise AssertionError(f"lumen=true missing cx/cy on {fname}")
            else:
                if fr.get("cx") is not None or fr.get("cy") is not None:
                    raise AssertionError(f"lumen=false has non-null cx/cy on {fname}")

    actual_files = sorted(p.name for p in out_dir.glob("lx-*.jpg"))
    if actual_files != sorted(expected_files):
        missing = sorted(set(expected_files) - set(actual_files))
        extra = sorted(set(actual_files) - set(expected_files))
        raise AssertionError(f"Shipped file mismatch: missing={missing[:5]}, extra={extra[:5]}")

    sizes: list[int] = []
    bad_dims: list[tuple[str, tuple[int, int]]] = []
    non_prog: list[str] = []
    oversize: list[tuple[str, int]] = []

    cols = args.cols
    tile = args.tile_size
    lh = 20
    pad = 3
    n = len(frame_items)
    rows = math.ceil(n / cols)
    sheet = Image.new("RGB", (cols * (tile + pad) + pad, rows * (tile + lh + pad) + pad), (18, 18, 22))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=12)

    for k, (key, idx, fr) in enumerate(frame_items):
        fpath = out_dir / f"lx-{key}-{idx:02d}.jpg"
        sz = os.path.getsize(fpath)
        sizes.append(sz)
        if sz >= _MAX_FRAME_BYTES:
            oversize.append((fpath.name, sz))
        im = Image.open(fpath)
        if im.size != (_OUT_SIZE, _OUT_SIZE):
            bad_dims.append((fpath.name, im.size))
        if not im.info.get("progressive"):
            non_prog.append(fpath.name)

        r_idx, c_idx = k // cols, k % cols
        x0 = pad + c_idx * (tile + pad)
        y0 = pad + r_idx * (tile + lh + pad)
        sheet.paste(im.convert("RGB").resize((tile, tile), Image.Resampling.BILINEAR), (x0, y0))
        draw.rectangle((x0, y0 + tile, x0 + tile - 1, y0 + tile + lh - 1), fill=(28, 30, 36))
        draw.text((x0 + 3, y0 + tile + 3), f"{key}-{idx:02d} {sz/1024:.1f}K", fill=(235, 240, 245), font=font)

    sheet_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(sheet_path, "JPEG", quality=88)

    total_bytes = sum(sizes)
    if bad_dims or non_prog or oversize or total_bytes >= 5 * 1024 * 1024:
        raise AssertionError(
            f"Validation failed: bad_dims={bad_dims}, non_prog={non_prog}, "
            f"oversize={oversize}, total_bytes={total_bytes}"
        )

    print(
        f"Checked {n} shipped frames across {len(clips)} clips -> {sheet_path} ({sheet.width}x{sheet.height})\n"
        f"  dims!={_OUT_SIZE}: {len(bad_dims)}, non-progressive: {len(non_prog)}, >=40KB: {len(oversize)}\n"
        f"  min={min(sizes)} B ({min(sizes)/1024:.1f} KB), median={int(np.median(sizes))} B, "
        f"max={max(sizes)} B ({max(sizes)/1024:.1f} KB)\n"
        f"  total={total_bytes} B ({total_bytes/(1024*1024):.3f} MB)"
    )
    for key, clip in clips.items():
        ksizes = [os.path.getsize(out_dir / f"lx-{key}-{i:02d}.jpg") for i in range(len(clip["frames"]))]
        print(
            f"  {key:6s}: {len(ksizes):2d} frames, still={str(clip['still']):5s}, "
            f"max={max(ksizes)/1024:.1f} KB, sum={sum(ksizes)/1024:.1f} KB, src={clip['src']}"
        )


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Real lesion approach clip builder for Endoscopy Lab")
    sub = p.add_subparsers(dest="cmd", required=True)

    ex = sub.add_parser("extract", help="Sequentially decode and crop windowed candidate frames")
    ex.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    ex.add_argument("--keys", nargs="*", default=None)
    ex.add_argument("--force", action="store_true")
    ex.set_defaults(func=cmd_extract)

    sc = sub.add_parser("score", help="Score candidate frames")
    sc.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    sc.add_argument("--scores", default=str(DEFAULT_SCORES))
    sc.add_argument("--workers", type=int, default=0)
    sc.set_defaults(func=cmd_score)

    sh = sub.add_parser("sheets", help="Render candidate contact sheets")
    sh.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    sh.add_argument("--scores", default=str(DEFAULT_SCORES))
    sh.add_argument("--cols", type=int, default=8)
    sh.add_argument("--tile-size", type=int, default=200)
    sh.set_defaults(func=cmd_sheets)

    bd = sub.add_parser("build", help="Export shipped lx-* frames and lx-marks-* sheets")
    bd.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    bd.add_argument("--out-dir", default=str(OUT_DIR))
    bd.add_argument("--keys", nargs="*", default=None)
    bd.set_defaults(func=cmd_build)

    fc = sub.add_parser("fill-corners", help="Paint scope corners in already shipped lx-* frames (in place)")
    fc.add_argument("--out-dir", default=str(OUT_DIR))
    fc.set_defaults(func=lambda a: [print(f.name, _save_shipped_frame(Image.open(f).copy(), f)) for f in sorted(Path(a.out_dir).glob("lx-*-[0-9][0-9].jpg"))])

    ck = sub.add_parser("check", help="Verify shipped assets and render lx-shipped.jpg")
    ck.add_argument("--out-dir", default=str(OUT_DIR))
    ck.add_argument("--json-out", default=str(OUT_DIR / "lx.json"))
    ck.add_argument("--meta", default=str(TMP_DIR / "lx-clips-meta.json"))
    ck.add_argument("--sheet", default=str(TMP_DIR / "lx-shipped.jpg"))
    ck.add_argument("--cols", type=int, default=12)
    ck.add_argument("--tile-size", type=int, default=180)
    ck.add_argument("--no-write-json", action="store_true")
    ck.set_defaults(func=cmd_check)
    return p


def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
