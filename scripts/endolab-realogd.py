#!/usr/bin/env python3
"""Extract, score, inspect, and ship HyperKvasir upper GI frames for Endoscopy Lab.

Uses python3, numpy, Pillow, and /opt/homebrew/bin/ffmpeg (no cv2).

Usage:
    python3 scripts/endolab-realogd.py extract
    python3 scripts/endolab-realogd.py score
    python3 scripts/endolab-realogd.py sheets
    python3 scripts/endolab-realogd.py ship
    python3 scripts/endolab-realogd.py check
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
DEFAULT_VIDEO_ROOT = Path("/Volumes/WD BLACK SN7100 1TB Media/stewardmd/hyperkvasir-videos/labeled-videos")
DEFAULT_RAW_DIR = Path(".claude-tmp/og-raw")
DEFAULT_SCORES = Path(".claude-tmp/og-scores.json")

# Source videos and clean square crop boxes (x0, y0, x1, y1) inside the octagon,
# clear of all VESA/patient/date corner overlays and black bevel edges.
VIDEO_SPECS = {
    "67e7ae14-0595-466e-aa7b-9d8a06c59e12": {
        "rel": "upper-gi-tract/pathological-findings/esophagitis/67e7ae14-0595-466e-aa7b-9d8a06c59e12.avi",
        "crop": (190, 65, 1080, 955),
        "max_sec": None,
    },
    "3e3a7ac0-4244-46cc-89a1-44ce84dd1ccf": {
        "rel": "upper-gi-tract/pathological-findings/esophagitis/3e3a7ac0-4244-46cc-89a1-44ce84dd1ccf.avi",
        "crop": (648, 54, 1612, 1018),
        "max_sec": None,
    },
    "7940116d-cb1c-4f77-8ebc-248f5995d236": {
        "rel": "upper-gi-tract/anatomical-landmarks/z-line/7940116d-cb1c-4f77-8ebc-248f5995d236.avi",
        "crop": (190, 65, 1080, 955),
        "max_sec": None,
    },
    "e3f6787b-ab57-4d07-8492-b4a7e51f71b2": {
        "rel": "upper-gi-tract/pathological-findings/barretts/e3f6787b-ab57-4d07-8492-b4a7e51f71b2.avi",
        "crop": (190, 65, 1080, 955),
        "max_sec": 14.0,
    },
    "e8e36826-f370-4f4a-ae81-caba8fb3c604": {
        "rel": "upper-gi-tract/anatomical-landmarks/retroflex-stomach/e8e36826-f370-4f4a-ae81-caba8fb3c604.avi",
        "crop": (190, 65, 1080, 955),
        "max_sec": None,
    },
}

# Anatomical progression from upper oesophagus through Z-line to gastric body.
# Each entry: (segment_name, video_id, t_start, t_end, target_count)
# If t_start > t_end, the segment was recorded during withdrawal and is reversed
# so the view advances top-down.
SHIP_PLAN = [
    ("oesophagus", "67e7ae14-0595-466e-aa7b-9d8a06c59e12", 38.3, 35.0, 24),
    ("oesophagus", "67e7ae14-0595-466e-aa7b-9d8a06c59e12", 34.5, 33.4, 10),
    ("oesophagus", "3e3a7ac0-4244-46cc-89a1-44ce84dd1ccf", 0.0, 0.6, 6),
    ("oesophagus", "3e3a7ac0-4244-46cc-89a1-44ce84dd1ccf", 2.0, 3.6, 16),
    ("oesophagus", "3e3a7ac0-4244-46cc-89a1-44ce84dd1ccf", 26.6, 30.6, 22),
    ("oesophagus", "3e3a7ac0-4244-46cc-89a1-44ce84dd1ccf", 32.2, 38.0, 36),
    ("oesophagus", "7940116d-cb1c-4f77-8ebc-248f5995d236", 20.8, 17.8, 16),
    ("zline", "7940116d-cb1c-4f77-8ebc-248f5995d236", 1.2, 6.5, 16),
    ("zline", "67e7ae14-0595-466e-aa7b-9d8a06c59e12", 9.8, 5.0, 8),
    ("stomach", "67e7ae14-0595-466e-aa7b-9d8a06c59e12", 4.8, 0.0, 26),
    ("stomach", "e3f6787b-ab57-4d07-8492-b4a7e51f71b2", 11.4, 13.0, 10),
    ("stomach", "7940116d-cb1c-4f77-8ebc-248f5995d236", 8.8, 10.2, 10),
    ("stomach", "e8e36826-f370-4f4a-ae81-caba8fb3c604", 12.1, 15.1, 16),
    ("stomach", "e8e36826-f370-4f4a-ae81-caba8fb3c604", 16.6, 19.6, 15),
    ("stomach", "e8e36826-f370-4f4a-ae81-caba8fb3c604", 24.0, 25.8, 9),
]

_EVAL_SIZE = 384
_WORKER_ROI = None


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


def _score_file(task: tuple[str, int, str]) -> dict:
    vid, idx, fpath_str = task
    im = Image.open(fpath_str).convert("RGB")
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
    inner_roi = _WORKER_ROI

    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = (maxc - minc) / (maxc + 1.0)
    lit = active & (maxc > 30.0)
    lit_nw = lit & (minc < 200.0)
    if lit_nw.any():
        rd_nw = float(((r - 0.5 * (g + b)) / (r + g + b + 1.0))[lit_nw].mean())
    else:
        rd_nw = 0.0
    grey_frac = float((sat[lit] < 0.35).mean()) if lit.any() else 1.0
    white_frac = float((minc[active] > 200.0).mean())
    # Yellow/bile/fluid sheet detector
    yellow_px = (r > 80.0) & (g > 75.0) & (b < 0.58 * g) & ((r - b) > 45.0)
    yellow_frac = float(yellow_px[active].mean())

    inside = bool(rd_nw > 0.06 and grey_frac < 0.88 and white_frac < 0.25)

    # Red-out: saturated orange/red with low local luminance variance
    lb = _box_blur_2d(lum_map, 4)
    l2b = _box_blur_2d(lum_map * lum_map, 4)
    lvar = np.maximum(0.0, l2b - lb * lb)
    ro_px = (r > 120.0) & (r > 2.0 * g) & (sat > 0.78) & (lvar < 30.0)
    redout = float(ro_px[active].mean())

    # Sharpness: 4-neighbour Laplacian variance on specular-clipped green channel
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

    # Lumen centre: centroid of darkest 6% after blur if compact and dark enough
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
    if inside and redout < 0.40 and len(xs) > 0:
        dark_mean = float(lum_b[dark].mean())
        mx_x = float(xs.mean())
        my_y = float(ys.mean())
        r_disc = math.sqrt(len(xs) / math.pi)
        rms = math.sqrt(float(np.mean((xs - mx_x) ** 2 + (ys - my_y) ** 2)))
        comp = (r_disc / rms) if rms > 0.0 else 0.0
        contrast_diff = med_inner - dark_mean
        contrast_ratio = dark_mean / (med_inner + 1e-5)
        if comp >= 0.60 and contrast_diff >= 24.0 and contrast_ratio <= 0.78:
            cx = round(mx_x / _EVAL_SIZE, 4)
            cy = round(my_y / _EVAL_SIZE, 4)

    return {
        "video": vid,
        "f": idx,
        "t": round((idx - 1) * 0.1, 1),
        "inside": inside,
        "redout": round(redout, 4),
        "raw_lap": lap_var,
        "lum": round(lum, 4),
        "rd_nw": round(rd_nw, 4),
        "yellow": round(yellow_frac, 4),
        "white": round(white_frac, 4),
        "cx": cx,
        "cy": cy,
    }


def cmd_extract(args) -> None:
    """Sequentially decode candidate videos at 10 fps and crop cleanly inside the octagon."""
    vroot = Path(args.video_root)
    raw_dir = Path(args.raw_dir)
    raw_dir.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    for vid, spec in VIDEO_SPECS.items():
        src = vroot / spec["rel"]
        if not src.exists():
            raise FileNotFoundError(f"Missing video: {src}")
        out_sub = raw_dir / vid
        if out_sub.exists() and any(out_sub.glob("f_*.jpg")) and not args.force:
            cnt = len(list(out_sub.glob("f_*.jpg")))
            print(f"Skip {vid[:8]} (already extracted {cnt} frames)")
            continue
        out_sub.mkdir(parents=True, exist_ok=True)
        for old in out_sub.glob("f_*.jpg"):
            old.unlink()

        x0, y0, x1, y1 = spec["crop"]
        w, h = x1 - x0, y1 - y0
        cmd = [FFMPEG, "-y", "-i", str(src)]
        if spec["max_sec"] is not None:
            cmd += ["-t", str(spec["max_sec"])]
        cmd += [
            "-vf", f"fps=10,crop={w}:{h}:{x0}:{y0}",
            "-q:v", "2",
            str(out_sub / "f_%05d.jpg"),
        ]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        cnt = len(list(out_sub.glob("f_*.jpg")))
        print(f"Extracted {vid[:8]} -> {cnt} frames (crop {w}x{h}+{x0}+{y0})")

    print(f"Extraction finished in {time.time() - t0:.1f}s")


def cmd_score(args) -> None:
    """Score all extracted 10 fps frames."""
    raw_dir = Path(args.raw_dir)
    out_path = Path(args.scores)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    tasks = []
    for vid in VIDEO_SPECS:
        sub = raw_dir / vid
        files = sorted(sub.glob("f_*.jpg"))
        for f in files:
            idx = int(f.stem.split("_")[1])
            tasks.append((vid, idx, str(f)))

    workers = args.workers or min(8, os.cpu_count() or 4)
    with ProcessPoolExecutor(
        max_workers=workers,
        initializer=_init_worker,
        initargs=(_EVAL_SIZE,),
    ) as pool:
        raw_results = list(pool.map(_score_file, tasks, chunksize=40))

    inside_laps = np.array([r["raw_lap"] for r in raw_results if r["inside"]], dtype=np.float64)
    all_laps = np.array([r["raw_lap"] for r in raw_results], dtype=np.float64)
    ref = inside_laps if len(inside_laps) else all_laps
    lap_min = float(np.min(ref))
    lap_p99 = float(np.percentile(ref, 99.0))
    log_min = math.log1p(lap_min)
    log_p99 = math.log1p(lap_p99)
    denom = max(1e-6, log_p99 - log_min)

    by_video: dict[str, list[dict]] = {vid: [] for vid in VIDEO_SPECS}
    for r in raw_results:
        sharp = max(0.0, min(1.0, (math.log1p(r["raw_lap"]) - log_min) / denom))
        clear = bool(
            r["inside"]
            and r["redout"] < 0.20
            and sharp >= 0.20
            and r["yellow"] < 0.03
            and r["white"] < 0.14
            and r["lum"] >= 0.07
        )
        entry = {
            "f": r["f"],
            "t": r["t"],
            "inside": r["inside"],
            "redout": r["redout"],
            "sharp": round(sharp, 4),
            "lum": r["lum"],
            "rd_nw": r["rd_nw"],
            "yellow": r["yellow"],
            "white": r["white"],
            "cx": r["cx"],
            "cy": r["cy"],
            "lumen": r["cx"] is not None and r["cy"] is not None,
            "clear": clear,
        }
        by_video[r["video"]].append(entry)

    payload = {
        "eval_size": _EVAL_SIZE,
        "lap_norm": {
            "min": round(lap_min, 3),
            "p99": round(lap_p99, 3),
            "max": round(float(np.max(ref)), 3),
        },
        "videos": by_video,
    }
    with open(out_path, "w") as fh:
        json.dump(payload, fh, indent=1)

    total = len(raw_results)
    clear_cnt = sum(1 for v in by_video.values() for x in v if x["clear"])
    lumen_cnt = sum(1 for v in by_video.values() for x in v if x["lumen"])
    print(f"Scored {total} frames in {time.time() - t0:.1f}s -> {out_path}")
    print(f"  lap_norm=[{lap_min:.2f}, p99={lap_p99:.2f}], clear={clear_cnt}/{total}, lumen={lumen_cnt}/{total}")
    for vid, items in by_video.items():
        c = sum(1 for x in items if x["clear"])
        l = sum(1 for x in items if x["lumen"])
        print(f"  {vid[:8]}: {len(items)} frames, clear={c}, lumen={l}")


def cmd_sheets(args) -> None:
    """Render 10 fps candidate contact sheets for visual inspection."""
    raw_dir = Path(args.raw_dir)
    with open(args.scores) as fh:
        sc_data = json.load(fh)

    font = ImageFont.load_default(size=12)
    cols = args.cols
    tile = args.tile_size
    lh = 20
    pad = 3

    for vid, items in sc_data["videos"].items():
        # Render candidate windows or every 2nd frame for full video overview
        step = args.step
        subset = items[::step]
        rows = math.ceil(len(subset) / cols)
        sheet = Image.new("RGB", (cols * (tile + pad) + pad, rows * (tile + lh + pad) + pad), (18, 18, 22))
        draw = ImageDraw.Draw(sheet)

        for k, entry in enumerate(subset):
            r, c = k // cols, k % cols
            x0, y0 = pad + c * (tile + pad), pad + r * (tile + lh + pad)
            fpath = raw_dir / vid / f"f_{entry['f']:05d}.jpg"
            im = Image.open(fpath).resize((tile, tile), Image.Resampling.BILINEAR)
            sheet.paste(im, (x0, y0))
            if entry["lumen"]:
                lx = x0 + int(entry["cx"] * tile)
                ly = y0 + int(entry["cy"] * tile)
                draw.ellipse((lx - 4, ly - 4, lx + 4, ly + 4), outline=(0, 230, 255), width=2)
            col = (235, 240, 245) if entry["clear"] else (255, 110, 110)
            tag = "OK" if entry["clear"] else "NO"
            draw.rectangle((x0, y0 + tile, x0 + tile - 1, y0 + tile + lh - 1), fill=(28, 30, 36))
            draw.text((x0 + 3, y0 + tile + 3), f"{entry['t']:.1f}s {tag} s{entry['sharp']:.2f}", fill=col, font=font)

        out_path = Path(f".claude-tmp/og-cand-{vid[:8]}.jpg")
        sheet.save(out_path, "JPEG", quality=85)
        print(f"Wrote {out_path} ({len(subset)} tiles)")


def _export_frame(task: tuple[str, str, int, int]) -> tuple[str, int]:
    src_str, dst_str, size, quality = task
    im = Image.open(src_str).convert("RGB")
    im = im.resize((size, size), Image.Resampling.LANCZOS)
    im.save(dst_str, "JPEG", quality=quality, progressive=True, optimize=True)
    return Path(dst_str).name, os.path.getsize(dst_str)


def cmd_ship(args) -> None:
    """Select clean frames along SHIP_PLAN and export 384x384 progressive JPEGs + og.json."""
    raw_dir = Path(args.raw_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    json_out = Path(args.json_out)

    with open(args.scores) as fh:
        sc_data = json.load(fh)
    videos = sc_data["videos"]

    picked: list[tuple[str, str, dict]] = []
    for seg_name, vid, t_a, t_b, count in SHIP_PLAN:
        items = videos[vid]
        lo, hi = min(t_a, t_b), max(t_a, t_b)
        in_range = [x for x in items if lo - 1e-6 <= x["t"] <= hi + 1e-6]
        if t_a > t_b:
            in_range = list(reversed(in_range))
        if not in_range:
            raise RuntimeError(f"No frames for {seg_name} {vid[:8]} [{t_a}, {t_b}]")

        # Partition in_range into contiguous non-overlapping buckets so time stays monotonic
        n_avail = len(in_range)
        last_idx = -1
        for s_idx in range(count):
            b_lo = max(last_idx + 1, int(round(s_idx * n_avail / count)))
            b_hi = max(b_lo + 1, int(round((s_idx + 1) * n_avail / count)))
            b_hi = min(n_avail, b_hi)
            if b_lo >= n_avail:
                break
            bucket = [in_range[j] for j in range(b_lo, b_hi) if in_range[j]["clear"]]
            if not bucket:
                bucket = [
                    in_range[j]
                    for j in range(b_lo, b_hi)
                    if in_range[j]["inside"] and in_range[j]["redout"] < 0.20
                ]
            if not bucket:
                continue
            mid_pos = 0.5 * (b_lo + b_hi - 1)
            best = max(
                bucket,
                key=lambda x: (
                    1 if x["clear"] else 0,
                    1 if x["lumen"] else 0,
                    x["sharp"],
                    -abs(in_range.index(x) - mid_pos),
                ),
            )
            last_idx = in_range.index(best)
            picked.append((seg_name, vid, best))

    if len(picked) > 240:
        picked = picked[:240]

    for old_jpg in out_dir.glob("og-*.jpg"):
        old_jpg.unlink()

    tasks = [
        (str(raw_dir / vid / f"f_{entry['f']:05d}.jpg"), str(out_dir / f"og-{i:03d}.jpg"), args.size, args.quality)
        for i, (_, vid, entry) in enumerate(picked)
    ]
    workers = args.workers or min(8, os.cpu_count() or 4)
    with ProcessPoolExecutor(max_workers=workers) as pool:
        exported = list(pool.map(_export_frame, tasks, chunksize=20))

    sizes = [sz for _, sz in exported]
    total_bytes = sum(sizes)
    max_bytes = max(sizes) if sizes else 0

    frames_json = []
    seg_indices: dict[str, list[int]] = {"oesophagus": [], "zline": [], "stomach": []}
    for i, (seg_name, vid, entry) in enumerate(picked):
        frames_json.append({
            "video": vid,
            "t": entry["t"],
            "cx": entry["cx"],
            "cy": entry["cy"],
            "lumen": entry["lumen"],
            "clear": entry["clear"],
            "sharp": entry["sharp"],
        })
        seg_indices[seg_name].append(i)

    segments_json = {
        k: ([v[0], v[-1]] if v else [])
        for k, v in seg_indices.items()
    }

    payload = {
        "source": "HyperKvasir labelled videos",
        "licence": "CC BY 4.0",
        "frames": frames_json,
        "segments": segments_json,
    }
    with open(json_out, "w") as fh:
        json.dump(payload, fh, separators=(",", ":"))
        fh.write("\n")

    print(
        f"Shipped {len(frames_json)} frames -> {out_dir}/og-000..og-{len(frames_json)-1:03d}.jpg & {json_out}\n"
        f"  segments: {segments_json}\n"
        f"  max file: {max_bytes} B ({max_bytes/1024:.1f} KB), total: {total_bytes} B ({total_bytes/(1024*1024):.2f} MB)"
    )


def cmd_check(args) -> None:
    """Verify shipped frames and build contact sheet .claude-tmp/og-shipped.jpg."""
    out_dir = Path(args.out_dir)
    json_path = Path(args.json_out)
    sheet_path = Path(args.sheet)

    with open(json_path) as fh:
        og = json.load(fh)
    frames = og["frames"]
    n = len(frames)

    actual_files = sorted(p.name for p in out_dir.glob("og-*.jpg"))
    expected_files = [f"og-{i:03d}.jpg" for i in range(n)]
    if actual_files != expected_files:
        raise AssertionError(f"File mismatch: expected {len(expected_files)}, found {len(actual_files)}")

    sizes = []
    bad_dims = []
    non_prog = []
    cols = args.cols
    tile = args.tile_size
    lh = 22
    pad = 3
    rows = math.ceil(n / cols)
    sheet = Image.new("RGB", (cols * (tile + pad) + pad, rows * (tile + lh + pad) + pad), (18, 18, 22))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=12)

    for i, entry in enumerate(frames):
        fpath = out_dir / f"og-{i:03d}.jpg"
        sz = os.path.getsize(fpath)
        sizes.append(sz)
        im = Image.open(fpath)
        if im.size != (args.size, args.size):
            bad_dims.append((fpath.name, im.size))
        if not im.info.get("progressive"):
            non_prog.append(fpath.name)

        r, c = i // cols, i % cols
        x0, y0 = pad + c * (tile + pad), pad + r * (tile + lh + pad)
        sheet.paste(im.resize((tile, tile), Image.Resampling.BILINEAR), (x0, y0))
        if entry.get("lumen") and entry.get("cx") is not None:
            lx = x0 + int(entry["cx"] * tile)
            ly = y0 + int(entry["cy"] * tile)
            draw.ellipse((lx - 4, ly - 4, lx + 4, ly + 4), outline=(0, 230, 255), width=2)
        draw.rectangle((x0, y0 + tile, x0 + tile - 1, y0 + tile + lh - 1), fill=(28, 30, 36))
        col = (235, 240, 245) if entry.get("clear") else (255, 190, 90)
        draw.text((x0 + 3, y0 + tile + 4), f"{i:03d} {entry['video'][:6]} {entry['t']:.1f}", fill=col, font=font)

    sheet_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(sheet_path, "JPEG", quality=85)

    total_bytes = sum(sizes)
    max_bytes = max(sizes)
    min_bytes = min(sizes)
    clear_cnt = sum(1 for f in frames if f.get("clear"))
    lumen_cnt = sum(1 for f in frames if f.get("lumen"))
    print(
        f"Checked {n} shipped frames -> {sheet_path} ({sheet.width}x{sheet.height})\n"
        f"  dims!={args.size}: {len(bad_dims)}, non-progressive: {len(non_prog)}\n"
        f"  min={min_bytes} B, median={int(np.median(sizes))} B, max={max_bytes} B ({max_bytes/1024:.1f} KB)\n"
        f"  total={total_bytes} B ({total_bytes/(1024*1024):.3f} MB), clear={clear_cnt}/{n}, lumen={lumen_cnt}/{n}\n"
        f"  segments={og['segments']}"
    )


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="HyperKvasir upper GI video frame extractor")
    sub = p.add_subparsers(dest="cmd", required=True)

    ex = sub.add_parser("extract", help="Decode candidate videos at 10 fps")
    ex.add_argument("--video-root", default=str(DEFAULT_VIDEO_ROOT))
    ex.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    ex.add_argument("--force", action="store_true")
    ex.set_defaults(func=cmd_extract)

    sc = sub.add_parser("score", help="Score extracted 10 fps frames")
    sc.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    sc.add_argument("--scores", default=str(DEFAULT_SCORES))
    sc.add_argument("--workers", type=int, default=0)
    sc.set_defaults(func=cmd_score)

    sh = sub.add_parser("sheets", help="Render candidate contact sheets")
    sh.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    sh.add_argument("--scores", default=str(DEFAULT_SCORES))
    sh.add_argument("--step", type=int, default=2)
    sh.add_argument("--cols", type=int, default=10)
    sh.add_argument("--tile-size", type=int, default=180)
    sh.set_defaults(func=cmd_sheets)

    sp = sub.add_parser("ship", help="Select and export up to 240 frames + og.json")
    sp.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    sp.add_argument("--scores", default=str(DEFAULT_SCORES))
    sp.add_argument("--out-dir", default="assets/endolab")
    sp.add_argument("--json-out", default="assets/endolab/og.json")
    sp.add_argument("--size", type=int, default=384)
    sp.add_argument("--quality", type=int, default=70)
    sp.add_argument("--workers", type=int, default=0)
    sp.set_defaults(func=cmd_ship)

    ck = sub.add_parser("check", help="Verify shipped frames and build og-shipped.jpg")
    ck.add_argument("--out-dir", default="assets/endolab")
    ck.add_argument("--json-out", default="assets/endolab/og.json")
    ck.add_argument("--sheet", default=".claude-tmp/og-shipped.jpg")
    ck.add_argument("--cols", type=int, default=16)
    ck.add_argument("--tile-size", type=int, default=180)
    ck.add_argument("--size", type=int, default=384)
    ck.set_defaults(func=cmd_check)
    return p


def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
