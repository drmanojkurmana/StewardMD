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


def cmd_build(args) -> None:
    """Placeholder for Phase 2/3 clip export & mark sheets."""
    raise NotImplementedError("Populate clip plans and per-frame marks in Phase 2/3")


def cmd_check(args) -> None:
    """Placeholder for Phase 4 full shipped verification."""
    raise NotImplementedError("Run full verification in Phase 4")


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
    bd.set_defaults(func=cmd_build)

    ck = sub.add_parser("check", help="Verify shipped assets and render lx-shipped.jpg")
    ck.set_defaults(func=cmd_check)
    return p


def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
