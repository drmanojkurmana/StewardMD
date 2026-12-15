#!/usr/bin/env python3
"""Score and extract REAL-Colon 001-011 frames for Endoscopy Lab.

Uses python3, numpy, and Pillow only (no cv2).

Phase 1-4 usage:
    python3 scripts/endolab-realcolon.py score
    python3 scripts/endolab-realcolon.py sheets
    python3 scripts/endolab-realcolon.py ship
    python3 scripts/endolab-realcolon.py check
"""
import argparse
import json
import math
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

DEFAULT_SRC = Path("/Users/mkk/Downloads/Approved Images for Reuse/001-011_frames")
DEFAULT_SCORES = Path(".claude-tmp/rc-scores.json")

_WORKER_CTX = {}


def box_blur_2d(arr: np.ndarray, radius: int) -> np.ndarray:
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


def find_frame_indices(src_dir: Path) -> list[int]:
    """Return sorted integer frame indices from 001-011_<n>.jpg files."""
    indices = []
    for entry in os.scandir(src_dir):
        name = entry.name
        if name.startswith("001-011_") and name.endswith(".jpg"):
            stem = name[len("001-011_"):-len(".jpg")]
            if stem.isdigit():
                indices.append(int(stem))
    indices.sort()
    return indices


def detect_octagon_crop(src_dir: Path, indices: list[int]):
    """Detect the active octagon bounding square and interior masks."""
    n = len(indices)
    sample_idx = [indices[int(i * (n - 1) / 9)] for i in range(10)]
    mx = None
    for idx in sample_idx:
        arr = np.asarray(Image.open(src_dir / f"001-011_{idx}.jpg")).max(axis=2)
        mx = arr if mx is None else np.maximum(mx, arr)

    active_full = mx > 15
    valid_cols = np.where(active_full.sum(axis=0) > 50)[0]
    valid_rows = np.where(active_full.sum(axis=1) > 50)[0]
    x_min, x_max = int(valid_cols[0]), int(valid_cols[-1]) + 1
    y_min, y_max = int(valid_rows[0]), int(valid_rows[-1]) + 1

    w = x_max - x_min
    h = y_max - y_min
    side = min(w, h)
    cx_box = (x_min + x_max) // 2
    cy_box = (y_min + y_max) // 2
    cx0 = max(0, cx_box - side // 2)
    cy0 = max(0, cy_box - side // 2)
    crop_box = (cx0, cy0, cx0 + side, cy0 + side)

    active_crop = active_full[cy0:cy0 + side, cx0:cx0 + side]
    eroded = np.asarray(
        Image.fromarray((active_crop * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(8))
    ) > 250

    yy, xx = np.ogrid[:side, :side]
    r_inner = 0.455 * side
    inner_roi = ((xx - side * 0.5) ** 2 + (yy - side * 0.5) ** 2) <= (r_inner ** 2)
    return crop_box, eroded, inner_roi


def _init_worker(src_dir_str: str, crop_box: tuple, eroded: np.ndarray, inner_roi: np.ndarray):
    _WORKER_CTX["src_dir"] = Path(src_dir_str)
    _WORKER_CTX["crop_box"] = crop_box
    _WORKER_CTX["eroded"] = eroded
    _WORKER_CTX["eroded_lap"] = eroded[1:-1, 1:-1]
    _WORKER_CTX["inner_roi"] = inner_roi
    _WORKER_CTX["side"] = crop_box[2] - crop_box[0]


def _score_one(idx: int) -> dict:
    src_dir = _WORKER_CTX["src_dir"]
    crop_box = _WORKER_CTX["crop_box"]
    eroded = _WORKER_CTX["eroded"]
    eroded_lap = _WORKER_CTX["eroded_lap"]
    inner_roi = _WORKER_CTX["inner_roi"]
    side = _WORKER_CTX["side"]

    im = Image.open(src_dir / f"001-011_{idx}.jpg").crop(crop_box)
    arr = np.asarray(im, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum_map = 0.299 * r + 0.587 * g + 0.114 * b

    # Inside vs outside (skin / hair / drape / blown-out white)
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = (maxc - minc) / (maxc + 1.0)
    lit = eroded & (maxc > 30.0)
    lit_nw = lit & (minc < 200.0)
    if lit_nw.any():
        rd_nw = float(((r - 0.5 * (g + b)) / (r + g + b + 1.0))[lit_nw].mean())
    else:
        rd_nw = 0.0
    if lit.any():
        grey_frac = float((sat[lit] < 0.35).mean())
    else:
        grey_frac = 1.0
    white_frac = float((minc[eroded] > 180.0).mean())
    inside = bool(rd_nw > 0.155 and grey_frac < 0.35 and white_frac < 0.25)

    # Red-out: saturated orange/red pixels with low local variance
    lb = box_blur_2d(lum_map, 7)
    l2b = box_blur_2d(lum_map * lum_map, 7)
    lvar = np.maximum(0.0, l2b - lb * lb)
    ro_px = (r > 120.0) & (r > 2.0 * g) & (sat > 0.80) & (lvar < 25.0)
    redout = float(ro_px[eroded].mean())

    # Sharpness: variance of 4-neighbour Laplacian on green channel
    lap = (
        -4.0 * g[1:-1, 1:-1]
        + g[:-2, 1:-1]
        + g[2:, 1:-1]
        + g[1:-1, :-2]
        + g[1:-1, 2:]
    )
    lap_var = float(lap[eroded_lap].var())

    # Mean luminance normalised 0..1
    lum = float(lum_map[eroded].mean() / 255.0)

    # Lumen centre: centroid of darkest 6% after 15 px blur if compact
    med_inner = float(np.median(lum_map[inner_roi]))
    lum_fill = np.where(inner_roi, lum_map, med_inner)
    lum_b15 = np.asarray(
        Image.fromarray(np.clip(lum_fill, 0.0, 255.0).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(15)
        ),
        dtype=np.float32,
    )
    thresh = float(np.percentile(lum_b15[inner_roi], 6.0))
    dark = inner_roi & (lum_b15 <= thresh)
    ys, xs = np.where(dark)

    cx = None
    cy = None
    if inside and redout < 0.50 and len(xs) > 0:
        dark_mean = float(lum_b15[dark].mean())
        mx_x = float(xs.mean())
        my_y = float(ys.mean())
        r_disc = math.sqrt(len(xs) / math.pi)
        rms = math.sqrt(float(np.mean((xs - mx_x) ** 2 + (ys - my_y) ** 2)))
        comp = (r_disc / rms) if rms > 0.0 else 0.0
        contrast_diff = med_inner - dark_mean
        contrast_ratio = dark_mean / (med_inner + 1e-5)
        if comp >= 0.62 and contrast_diff >= 28.0 and contrast_ratio <= 0.76:
            cx = round(mx_x / side, 4)
            cy = round(my_y / side, 4)

    return {
        "f": idx,
        "inside": inside,
        "redout": round(redout, 4),
        "raw_lap": lap_var,
        "lum": round(lum, 4),
        "cx": cx,
        "cy": cy,
    }


def cmd_score(args) -> None:
    src_dir = Path(args.src)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    t0 = time.time()
    all_indices = find_frame_indices(src_dir)
    target_indices = [i for i in all_indices if i % args.stride == 0]
    crop_box, eroded, inner_roi = detect_octagon_crop(src_dir, all_indices)

    workers = args.workers or min(8, os.cpu_count() or 4)
    with ProcessPoolExecutor(
        max_workers=workers,
        initializer=_init_worker,
        initargs=(str(src_dir), crop_box, eroded, inner_roi),
    ) as pool:
        results = list(pool.map(_score_one, target_indices, chunksize=25))

    raw_laps = np.array([r["raw_lap"] for r in results], dtype=np.float64)
    inside_laps = np.array(
        [r["raw_lap"] for r in results if r["inside"]], dtype=np.float64
    )
    ref = inside_laps if len(inside_laps) else raw_laps
    lap_min = float(np.min(ref))
    lap_p99 = float(np.percentile(ref, 99.0))
    denom = max(1e-6, lap_p99 - lap_min)

    frames_out = []
    for r in results:
        sharp = max(0.0, min(1.0, (r["raw_lap"] - lap_min) / denom))
        frames_out.append({
            "f": r["f"],
            "inside": r["inside"],
            "redout": r["redout"],
            "sharp": round(sharp, 4),
            "lum": r["lum"],
            "cx": r["cx"],
            "cy": r["cy"],
        })

    payload = {
        "source_dir": str(src_dir),
        "stride": args.stride,
        "crop_box": list(crop_box),
        "total_source_frames": len(all_indices),
        "lap_norm": {
            "min": round(lap_min, 3),
            "p99": round(lap_p99, 3),
            "max": round(float(np.max(ref)), 3),
        },
        "frames": frames_out,
    }
    with open(out_path, "w") as fh:
        json.dump(payload, fh, indent=1)

    dt = time.time() - t0
    inside_cnt = sum(1 for f in frames_out if f["inside"])
    lumen_cnt = sum(1 for f in frames_out if f["cx"] is not None)
    redout_cnt = sum(1 for f in frames_out if f["redout"] >= 0.5)
    print(
        f"Scored {len(frames_out)} frames (stride={args.stride}) in {dt:.1f}s -> {out_path}\n"
        f"  crop_box={crop_box}, inside={inside_cnt}/{len(frames_out)}, "
        f"redout(>=0.5)={redout_cnt}, lumen={lumen_cnt}, "
        f"lap_norm=[{lap_min:.2f}, p99={lap_p99:.2f}, max={float(np.max(ref)):.2f}]"
    )


def _render_sheet(
    src_dir: Path,
    crop_box: tuple[int, int, int, int],
    scores_map: dict[int, dict],
    indices: list[int],
    out_path: Path,
    cols: int = 6,
    tile_size: int = 240,
    label_h: int = 28,
) -> None:
    """Render a labelled JPEG contact sheet for the given frame indices."""
    rows = math.ceil(len(indices) / cols)
    pad = 4
    cell_w = tile_size + pad
    cell_h = tile_size + label_h + pad
    sheet = Image.new("RGB", (cols * cell_w + pad, rows * cell_h + pad), (18, 18, 22))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=16)

    for k, idx in enumerate(indices):
        r = k // cols
        c = k % cols
        x0 = pad + c * cell_w
        y0 = pad + r * cell_h

        im = Image.open(src_dir / f"001-011_{idx}.jpg").crop(crop_box)
        im = im.resize((tile_size, tile_size), Image.Resampling.BILINEAR)
        sheet.paste(im, (x0, y0))

        sc = scores_map.get(idx)
        if sc and sc.get("cx") is not None and sc.get("cy") is not None:
            lx = x0 + int(sc["cx"] * tile_size)
            ly = y0 + int(sc["cy"] * tile_size)
            draw.ellipse((lx - 5, ly - 5, lx + 5, ly + 5), outline=(0, 230, 255), width=2)

        t_sec = idx / 30.0
        mm = int(t_sec // 60)
        ss = int(t_sec % 60)
        if sc:
            tag = "OUT" if not sc["inside"] else f"r{sc['redout']:.1f} s{sc['sharp']:.2f}"
            color = (255, 110, 110) if not sc["inside"] else (
                (255, 190, 90) if sc["redout"] >= 0.5 else (235, 240, 245)
            )
            label = f"{idx:05d} ({mm}:{ss:02d}) {tag}"
        else:
            color = (235, 240, 245)
            label = f"{idx:05d} ({mm}:{ss:02d})"

        draw.rectangle((x0, y0 + tile_size, x0 + tile_size - 1, y0 + tile_size + label_h - 1), fill=(28, 30, 36))
        draw.text((x0 + 4, y0 + tile_size + 5), label, fill=color, font=font)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, "JPEG", quality=85)


def cmd_sheets(args) -> None:
    """Generate labelled contact sheets for Phase 2 visual inspection."""
    src_dir = Path(args.src)
    scores_path = Path(args.scores)
    scores_map: dict[int, dict] = {}
    crop_box = None
    if scores_path.exists():
        with open(scores_path) as fh:
            data = json.load(fh)
        crop_box = tuple(data["crop_box"])
        scores_map = {item["f"]: item for item in data["frames"]}

    all_indices = find_frame_indices(src_dir)
    if crop_box is None:
        crop_box, _, _ = detect_octagon_crop(src_dir, all_indices)

    end = args.end if args.end >= 0 else all_indices[-1]
    selected = [
        i for i in all_indices
        if args.start <= i <= end and (i - args.start) % args.stride == 0
    ]
    per_sheet = args.cols * args.rows
    n_sheets = math.ceil(len(selected) / per_sheet)
    for s in range(n_sheets):
        chunk = selected[s * per_sheet:(s + 1) * per_sheet]
        out_path = Path(f"{args.prefix}-{s + 1:02d}.jpg")
        _render_sheet(
            src_dir,
            crop_box,
            scores_map,
            chunk,
            out_path,
            cols=args.cols,
            tile_size=args.tile_size,
        )
        print(f"Wrote {out_path} ({len(chunk)} frames: {chunk[0]}..{chunk[-1]})")


DEFAULT_SEGMENT_CUTOFFS = [
    ("caecum", 12500),
    ("ascending", 13670),
    ("hepatic", 14420),
    ("transverse", 16900),
    ("splenic", 17000),
    ("descending", 19250),
    ("sigmoid", 21040),
    ("rectum", 10**9),
]


def _normalise_sharp(raw_lap: float, lap_min: float, lap_p99: float) -> float:
    denom = max(1e-6, lap_p99 - lap_min)
    return max(0.0, min(1.0, (raw_lap - lap_min) / denom))


def _export_frame(task: tuple[str, tuple[int, int, int, int], str, int, int]) -> tuple[str, int]:
    """Crop, resize, and save one progressive JPEG frame; return (filename, byte_size)."""
    src_path_str, crop_box, dst_path_str, size, quality = task
    im = Image.open(src_path_str).crop(crop_box)
    im = im.resize((size, size), Image.Resampling.LANCZOS)
    im.save(dst_path_str, "JPEG", quality=quality, progressive=True, optimize=True)
    return Path(dst_path_str).name, os.path.getsize(dst_path_str)


def _compute_segment_ranges(selected_frames: list[dict]) -> dict[str, list[int]]:
    """Map landmark frame boundaries onto contiguous index ranges in selected_frames."""
    ranges: dict[str, list[int]] = {}
    idx = 0
    n = len(selected_frames)
    for seg_id, cutoff in DEFAULT_SEGMENT_CUTOFFS:
        start_idx = idx
        while idx < n and selected_frames[idx]["f"] < cutoff:
            idx += 1
        end_idx = idx - 1
        ranges[seg_id] = [start_idx, end_idx] if end_idx >= start_idx else []
    return ranges


def cmd_ship(args) -> None:
    """Phase 3: select withdrawal frames, write 384x384 JPEGs and rc.json."""
    t0 = time.time()
    src_dir = Path(args.src)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    json_out = Path(args.json_out)

    all_indices = find_frame_indices(src_dir)
    all_set = set(all_indices)

    scores_path = Path(args.scores)
    if scores_path.exists():
        with open(scores_path) as fh:
            sc_data = json.load(fh)
        crop_box = tuple(sc_data["crop_box"])
        lap_min = float(sc_data["lap_norm"]["min"])
        lap_p99 = float(sc_data["lap_norm"]["p99"])
        _, eroded, inner_roi = detect_octagon_crop(src_dir, all_indices)
    else:
        raise FileNotFoundError(f"Scores file not found: {scores_path}")

    # Generate evenly spaced slot centres across [start, end]
    slots = [
        round(args.start + i * (args.end - args.start) / max(1, args.count - 1))
        for i in range(args.count)
    ]
    windows = [
        (max(args.start, s - args.window), min(args.end, s + args.window))
        for s in slots
    ]
    cand_indices = sorted({
        f for lo, hi in windows for f in range(lo, hi + 1) if f in all_set
    })

    workers = args.workers or min(8, os.cpu_count() or 4)
    print(f"Scoring {len(cand_indices)} candidate frames across {len(slots)} slots...")
    with ProcessPoolExecutor(
        max_workers=workers,
        initializer=_init_worker,
        initargs=(str(src_dir), crop_box, eroded, inner_roi),
    ) as pool:
        raw_results = list(pool.map(_score_one, cand_indices, chunksize=50))

    cand_map: dict[int, dict] = {}
    for r in raw_results:
        r["sharp"] = round(_normalise_sharp(r["raw_lap"], lap_min, lap_p99), 4)
        cand_map[r["f"]] = r

    picked: list[dict] = []
    for lo, hi in windows:
        inside_cands = [
            cand_map[f]
            for f in range(lo, hi + 1)
            if f in cand_map and cand_map[f]["inside"]
        ]
        if not inside_cands:
            continue
        non_ro = [c for c in inside_cands if c["redout"] < 0.5]
        pool_cands = non_ro if non_ro else inside_cands
        best = max(pool_cands, key=lambda c: (c["sharp"], -c["redout"], -abs(c["f"] - (lo + hi) * 0.5)))
        picked.append(best)

    # Keep red-outs strictly under max_redout_frac (default 8%)
    while picked:
        ro_items = [c for c in picked if c["redout"] >= 0.5]
        if len(ro_items) < args.max_redout_frac * len(picked):
            break
        worst = max(ro_items, key=lambda c: (c["redout"], -c["sharp"]))
        picked.remove(worst)

    # Clean any stale rc-*.jpg files before exporting
    for old_jpg in out_dir.glob("rc-*.jpg"):
        old_jpg.unlink()

    export_tasks = [
        (
            str(src_dir / f"001-011_{c['f']}.jpg"),
            crop_box,
            str(out_dir / f"rc-{i:03d}.jpg"),
            args.size,
            args.quality,
        )
        for i, c in enumerate(picked)
    ]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        exported = list(pool.map(_export_frame, export_tasks, chunksize=20))

    sizes = [sz for _, sz in exported]
    total_bytes = sum(sizes)
    max_bytes = max(sizes) if sizes else 0

    frames_json = [
        {
            "f": c["f"],
            "cx": c["cx"],
            "cy": c["cy"],
            "lumen": c["cx"] is not None and c["cy"] is not None,
            "redout": bool(c["redout"] >= 0.5),
            "sharp": c["sharp"],
        }
        for c in picked
    ]
    segments_json = _compute_segment_ranges(frames_json)
    rc_payload = {
        "source": "REAL-Colon 001-011",
        "licence": "CC BY 4.0",
        "fps": 30,
        "frames": frames_json,
        "segments": segments_json,
    }
    with open(json_out, "w") as fh:
        json.dump(rc_payload, fh, separators=(",", ":"))
        fh.write("\n")

    ro_final = sum(1 for f in frames_json if f["redout"])
    lumen_final = sum(1 for f in frames_json if f["lumen"])
    dt = time.time() - t0
    print(
        f"Shipped {len(frames_json)} frames in {dt:.1f}s -> {out_dir}/rc-000..rc-{len(frames_json)-1:03d}.jpg & {json_out}\n"
        f"  f range: {frames_json[0]['f']}..{frames_json[-1]['f']}, "
        f"redouts: {ro_final}/{len(frames_json)} ({100.0 * ro_final / len(frames_json):.1f}%), "
        f"lumen: {lumen_final}/{len(frames_json)} ({100.0 * lumen_final / len(frames_json):.1f}%)\n"
        f"  max file: {max_bytes} B ({max_bytes / 1024:.1f} KB), "
        f"total: {total_bytes} B ({total_bytes / (1024 * 1024):.2f} MB)\n"
        f"  segments: {segments_json}"
    )


def cmd_check(args) -> None:
    """Phase 4: verify shipped frames and render a contact sheet of all shipped tiles."""
    out_dir = Path(args.out_dir)
    json_path = Path(args.json_out)
    sheet_path = Path(args.sheet)

    with open(json_path) as fh:
        rc = json.load(fh)
    frames = rc["frames"]
    n = len(frames)

    actual_files = sorted(p.name for p in out_dir.glob("rc-*.jpg"))
    expected_files = [f"rc-{i:03d}.jpg" for i in range(n)]
    if actual_files != expected_files:
        raise AssertionError(
            f"Shipped file mismatch: expected {len(expected_files)}, found {len(actual_files)}"
        )

    sizes: list[int] = []
    non_progressive: list[str] = []
    bad_dims: list[tuple[str, tuple[int, int]]] = []
    cols = args.cols
    tile = args.tile_size
    label_h = 22
    pad = 3
    rows = math.ceil(n / cols)
    sheet = Image.new("RGB", (cols * (tile + pad) + pad, rows * (tile + label_h + pad) + pad), (18, 18, 22))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=13)

    for i, entry in enumerate(frames):
        fpath = out_dir / f"rc-{i:03d}.jpg"
        sz = os.path.getsize(fpath)
        sizes.append(sz)
        im = Image.open(fpath)
        if im.size != (args.size, args.size):
            bad_dims.append((fpath.name, im.size))
        if not im.info.get("progressive"):
            non_progressive.append(fpath.name)

        r = i // cols
        c = i % cols
        x0 = pad + c * (tile + pad)
        y0 = pad + r * (tile + label_h + pad)
        sheet.paste(im.resize((tile, tile), Image.Resampling.BILINEAR), (x0, y0))

        if entry.get("lumen") and entry.get("cx") is not None and entry.get("cy") is not None:
            lx = x0 + int(entry["cx"] * tile)
            ly = y0 + int(entry["cy"] * tile)
            draw.ellipse((lx - 4, ly - 4, lx + 4, ly + 4), outline=(0, 230, 255), width=2)

        tag = "RO" if entry.get("redout") else f"s{entry['sharp']:.2f}"
        color = (255, 190, 90) if entry.get("redout") else (235, 240, 245)
        draw.rectangle((x0, y0 + tile, x0 + tile - 1, y0 + tile + label_h - 1), fill=(28, 30, 36))
        draw.text((x0 + 3, y0 + tile + 4), f"{i:03d} f{entry['f']} {tag}", fill=color, font=font)

    sheet_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(sheet_path, "JPEG", quality=85)

    # Also write 4 horizontal strip crops if requested for high-resolution inspection
    if args.strips > 1:
        strip_rows = math.ceil(rows / args.strips)
        cell_h = tile + label_h + pad
        for s_idx in range(args.strips):
            y_a = max(0, s_idx * strip_rows * cell_h)
            y_b = min(sheet.height, (s_idx + 1) * strip_rows * cell_h + pad)
            if y_b > y_a:
                crop_path = sheet_path.with_name(f"{sheet_path.stem}-part{s_idx + 1}.jpg")
                sheet.crop((0, y_a, sheet.width, y_b)).save(crop_path, "JPEG", quality=88)

    total_bytes = sum(sizes)
    min_bytes = min(sizes)
    max_bytes = max(sizes)
    max_idx = sizes.index(max_bytes)
    min_idx = sizes.index(min_bytes)
    ro_cnt = sum(1 for f in frames if f.get("redout"))
    lumen_cnt = sum(1 for f in frames if f.get("lumen"))
    mono = all(frames[i]["f"] < frames[i + 1]["f"] for i in range(n - 1))

    print(
        f"Checked {n} shipped frames -> {sheet_path} ({sheet.width}x{sheet.height}, "
        f"{os.path.getsize(sheet_path)} B)\n"
        f"  f range: {frames[0]['f']}..{frames[-1]['f']} (strictly increasing={mono})\n"
        f"  dimensions!=({args.size},{args.size}): {len(bad_dims)}, non-progressive: {len(non_progressive)}\n"
        f"  size min={min_bytes} B ({min_bytes/1024:.1f} KB, rc-{min_idx:03d}.jpg), "
        f"median={int(np.median(sizes))} B, "
        f"max={max_bytes} B ({max_bytes/1024:.1f} KB, rc-{max_idx:03d}.jpg)\n"
        f"  total={total_bytes} B ({total_bytes / (1024 * 1024):.3f} MB)\n"
        f"  redouts={ro_cnt}/{n} ({100.0 * ro_cnt / n:.2f}%), lumen={lumen_cnt}/{n} ({100.0 * lumen_cnt / n:.1f}%)"
    )


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="REAL-Colon 001-011 frame processor")
    sub = p.add_subparsers(dest="cmd", required=True)

    sc = sub.add_parser("score", help="Phase 1: compute frame scores")
    sc.add_argument("--src", default=str(DEFAULT_SRC), help="Input frames directory")
    sc.add_argument("--out", default=str(DEFAULT_SCORES), help="Output JSON path")
    sc.add_argument("--stride", type=int, default=10, help="Frame stride (default 10)")
    sc.add_argument("--workers", type=int, default=0, help="Parallel worker count")
    sc.set_defaults(func=cmd_score)

    sh = sub.add_parser("sheets", help="Phase 2: render labelled contact sheets")
    sh.add_argument("--src", default=str(DEFAULT_SRC), help="Input frames directory")
    sh.add_argument("--scores", default=str(DEFAULT_SCORES), help="Scores JSON path")
    sh.add_argument("--prefix", default=".claude-tmp/rc-sheet", help="Output sheet prefix")
    sh.add_argument("--start", type=int, default=0, help="Start frame index")
    sh.add_argument("--end", type=int, default=-1, help="End frame index (-1 for last)")
    sh.add_argument("--stride", type=int, default=100, help="Frame stride (default 100)")
    sh.add_argument("--cols", type=int, default=6, help="Columns per sheet")
    sh.add_argument("--rows", type=int, default=7, help="Rows per sheet")
    sh.add_argument("--tile-size", type=int, default=240, help="Square tile size in px")
    sh.set_defaults(func=cmd_sheets)

    sp = sub.add_parser("ship", help="Phase 3: select and export withdrawal frames")
    sp.add_argument("--src", default=str(DEFAULT_SRC), help="Input frames directory")
    sp.add_argument("--scores", default=str(DEFAULT_SCORES), help="Scores JSON path")
    sp.add_argument("--out-dir", default="assets/endolab", help="Output directory for rc-*.jpg")
    sp.add_argument("--json-out", default="assets/endolab/rc.json", help="Output rc.json path")
    sp.add_argument("--start", type=int, default=11360, help="Withdrawal start frame (caecum)")
    sp.add_argument("--end", type=int, default=23375, help="Withdrawal end frame (distal rectum)")
    sp.add_argument("--count", type=int, default=320, help="Target frame count (up to 320)")
    sp.add_argument("--window", type=int, default=15, help="Half-window +-frames around each slot")
    sp.add_argument("--max-redout-frac", type=float, default=0.08, help="Max redout fraction (<0.08)")
    sp.add_argument("--size", type=int, default=384, help="Output square image size")
    sp.add_argument("--quality", type=int, default=70, help="JPEG quality")
    sp.add_argument("--workers", type=int, default=0, help="Parallel worker count")
    sp.set_defaults(func=cmd_ship)

    ck = sub.add_parser("check", help="Phase 4: verify shipped frames and build contact sheet")
    ck.add_argument("--out-dir", default="assets/endolab", help="Directory containing rc-*.jpg")
    ck.add_argument("--json-out", default="assets/endolab/rc.json", help="Path to rc.json")
    ck.add_argument("--sheet", default=".claude-tmp/rc-shipped.jpg", help="Output contact sheet path")
    ck.add_argument("--cols", type=int, default=20, help="Columns in contact sheet")
    ck.add_argument("--tile-size", type=int, default=180, help="Square tile size in px")
    ck.add_argument("--size", type=int, default=384, help="Expected shipped image dimension")
    ck.add_argument("--strips", type=int, default=4, help="Number of horizontal strip crops for inspection")
    ck.set_defaults(func=cmd_check)
    return p


def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
