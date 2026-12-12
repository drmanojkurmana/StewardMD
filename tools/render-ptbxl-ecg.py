#!/usr/bin/env python3
"""Render real 12-lead PTB-XL WFDB signals (100 Hz) to clinical ECG paper WebP images."""

import json
import math
import os
import re
import struct
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

STD_LEADS = ["I", "II", "III", "AVR", "AVL", "AVF", "V1", "V2", "V3", "V4", "V5", "V6"]
DISPLAY_LABELS = {
    "I": "I", "II": "II", "III": "III",
    "AVR": "aVR", "AVL": "aVL", "AVF": "aVF",
    "V1": "V1", "V2": "V2", "V3": "V3", "V4": "V4", "V5": "V5", "V6": "V6",
}

# Colors (high-contrast clinical thermal ECG paper)
BG_COLOR = (255, 247, 246)
MINOR_GRID = (245, 212, 212)
MAJOR_GRID = (228, 168, 168)
TRACE_COLOR = (20, 22, 25)
LABEL_COLOR = (28, 34, 42)
CREDIT_COLOR = (92, 100, 112)
SEP_COLOR = (195, 130, 130)


def load_font(size):
    for p in (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/Library/Fonts/Arial.ttf",
    ):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def decode_wfdb_16(hea_path, dat_path):
    lines = [l.strip() for l in Path(hea_path).read_text(encoding="utf-8", errors="replace").splitlines() if l.strip() and not l.strip().startswith("#")]
    rec_parts = lines[0].split()
    nsig = int(rec_parts[1])
    fs = float(rec_parts[2].split("/")[0])
    nsamp = int(rec_parts[3])

    sigs = []
    for i in range(1, 1 + nsig):
        parts = lines[i].split()
        fmt = int(parts[1].split("x")[0].split(":")[0])
        if fmt != 16:
            raise ValueError(f"Unsupported WFDB format {fmt} in {hea_path}")
        gain_spec = parts[2].split("/")[0]
        m = re.match(r"^([\d.]+)(?:\((-?[\d.]+)\))?", gain_spec)
        gain = float(m.group(1)) if m else 1000.0
        if gain == 0:
            gain = 1000.0
        adczero = int(parts[4])
        baseline = float(m.group(2)) if (m and m.group(2) is not None) else float(adczero)
        initval = int(parts[5])
        desc = " ".join(parts[8:]).upper() if len(parts) > 8 else STD_LEADS[i - 1]
        sigs.append({"gain": gain, "baseline": baseline, "initval": initval, "desc": desc})

    raw = Path(dat_path).read_bytes()
    expected_bytes = nsamp * nsig * 2
    if len(raw) < expected_bytes:
        raise ValueError(f"Short .dat file {dat_path}: {len(raw)} < {expected_bytes}")
    vals = struct.unpack("<" + "h" * (nsamp * nsig), raw[:expected_bytes])

    channels = {}
    for ch, meta in enumerate(sigs):
        samples = [vals[i * nsig + ch] for i in range(nsamp)]
        if samples[0] != meta["initval"]:
            raise ValueError(f"initval mismatch ch {ch} in {dat_path}: {samples[0]} != {meta['initval']}")
        phys = [(v - meta["baseline"]) / meta["gain"] for v in samples]
        # Center constant DC offset using median so each lead sits cleanly on its row baseline
        s_sorted = sorted(phys)
        med = s_sorted[len(s_sorted) // 2]
        channels[meta["desc"]] = [max(-3.5, min(3.5, v - med)) for v in phys]
    return fs, nsamp, channels


def pick_strip_leads(rule_key, height):
    """For compact/narrow aspect images (<300px tall), pick 1 or 2 real leads that best show the finding."""
    rk = (rule_key or "").lower()
    two_rows = height >= 200
    if any(k in rk for k in ("clbbb", "ilbbb", "crbbb", "irbbb", "wpw", "asmi", "ami", "pmi", "almi")):
        return ["V1", "V5"] if two_rows else ["V1"]
    if any(k in rk for k in ("lvh", "rvh")):
        return ["V1", "V5"] if two_rows else ["V5"]
    if any(k in rk for k in ("imi", "ipmi", "iplmi", "ilmi", "aflt", "lafb", "lpfb")):
        return ["II", "AVF"] if two_rows else ["II"]
    if any(k in rk for k in ("lmi", "lae", "rae")):
        return ["II", "V1"] if two_rows else ["II"]
    if any(k in rk for k in ("afib", "pvc", "pac", "1avb", "2avb", "3avb", "svt", "sbrad", "stach", "sarrh", "nsr")):
        return ["II", "V1"] if two_rows else ["II"]
    return ["II", "V1"] if two_rows else ["II"]


def draw_ecg_grid(draw, W, H, x0, y0, gw, gh, px_per_mm):
    step1 = px_per_mm
    if step1 >= 2.2:
        x = x0
        while x <= x0 + gw + 0.5:
            draw.line([(x, y0), (x, y0 + gh)], fill=MINOR_GRID, width=1)
            x += step1
        y = y0
        while y <= y0 + gh + 0.5:
            draw.line([(x0, y), (x0 + gw, y)], fill=MINOR_GRID, width=1)
            y += step1
    step5 = px_per_mm * 5.0
    x = x0
    while x <= x0 + gw + 0.5:
        draw.line([(x, y0), (x, y0 + gh)], fill=MAJOR_GRID, width=2 if px_per_mm >= 4 else 1)
        x += step5
    y = y0
    while y <= y0 + gh + 0.5:
        draw.line([(x0, y), (x0 + gw, y)], fill=MAJOR_GRID, width=2 if px_per_mm >= 4 else 1)
        y += step5


def draw_cal_pulse(draw, x_start, y_base, px_per_mm, stroke_w):
    # Standard 1 mV (10 mm) x 0.2 s (5 mm) calibration square pulse
    h = 10.0 * px_per_mm
    lead_in = 1.2 * px_per_mm
    w_top = 5.0 * px_per_mm
    lead_out = 1.2 * px_per_mm
    pts = [
        (x_start, y_base),
        (x_start + lead_in, y_base),
        (x_start + lead_in, y_base - h),
        (x_start + lead_in + w_top, y_base - h),
        (x_start + lead_in + w_top, y_base),
        (x_start + lead_in + w_top + lead_out, y_base),
    ]
    draw.line(pts, fill=TRACE_COLOR, width=stroke_w, joint="curve")
    return x_start + lead_in + w_top + lead_out


def draw_trace_segment(draw, samples, fs, i_start, i_end, x_origin, y_base, px_per_mm, mv_scale, row_top, row_bot, stroke_w):
    # 25 mm/s -> 1 sample = (25 / fs) mm
    seg = samples[i_start:min(i_end, len(samples))]
    if len(seg) < 2:
        return
    # Center this lead window's constant DC offset on its median so baseline wander doesn't clip tall R waves
    seg_sorted = sorted(seg)
    seg_med = seg_sorted[len(seg_sorted) // 2]
    pts = []
    y_min = row_top + 2
    y_max = row_bot - 2
    for offset, raw_v in enumerate(seg):
        v = raw_v - seg_med
        t_sec = offset / fs
        px = x_origin + t_sec * 25.0 * px_per_mm
        py = y_base - v * 10.0 * mv_scale * px_per_mm
        if py < y_min:
            py = y_min
        elif py > y_max:
            py = y_max
        pts.append((px, py))
    if len(pts) >= 2:
        draw.line(pts, fill=TRACE_COLOR, width=stroke_w, joint="curve")


def render_record(hea_path, dat_path, out_path, width, height, ecg_id, rule_key=""):
    fs, nsamp, channels = decode_wfdb_16(hea_path, dat_path)

    # Render at 2x resolution for crisp anti-aliased lines and text
    S = 2
    W, H = width * S, height * S
    img = Image.new("RGB", (W, H), BG_COLOR)
    draw = ImageDraw.Draw(img)

    pad_x = max(12, int(W * 0.015))
    footer_h = max(24, int(28)) if H >= 340 else 20
    top_pad = max(8, int(H * 0.012))
    gw = W - 2 * pad_x
    gh = H - top_pad - footer_h

    # Standard 25 mm/s over 10s = 250 mm + ~8 mm calibration pulse
    px_per_mm = gw / 258.0
    cal_mm = 7.4
    trace_x0 = pad_x + cal_mm * px_per_mm
    stroke_w = max(2, round(px_per_mm * 0.36))

    font_lbl = load_font(max(18, min(30, int(px_per_mm * 3.4))))
    font_cred = load_font(max(14, min(22, int(footer_h * 0.62))))

    draw_ecg_grid(draw, W, H, pad_x, top_pad, gw, gh, px_per_mm)

    if height >= 450:
        # 4 rows: 3x4 12-lead (2.5s each) + 10s Lead II rhythm strip
        rows_cfg = [
            [("I", 0.0, 2.5), ("AVR", 2.5, 5.0), ("V1", 5.0, 7.5), ("V4", 7.5, 10.0)],
            [("II", 0.0, 2.5), ("AVL", 2.5, 5.0), ("V2", 5.0, 7.5), ("V5", 7.5, 10.0)],
            [("III", 0.0, 2.5), ("AVF", 2.5, 5.0), ("V3", 5.0, 7.5), ("V6", 7.5, 10.0)],
            [("II", 0.0, 10.0)],
        ]
    elif height >= 300:
        # 3 rows: 3x4 12-lead (2.5s each)
        rows_cfg = [
            [("I", 0.0, 2.5), ("AVR", 2.5, 5.0), ("V1", 5.0, 7.5), ("V4", 7.5, 10.0)],
            [("II", 0.0, 2.5), ("AVL", 2.5, 5.0), ("V2", 5.0, 7.5), ("V5", 7.5, 10.0)],
            [("III", 0.0, 2.5), ("AVF", 2.5, 5.0), ("V3", 5.0, 7.5), ("V6", 7.5, 10.0)],
        ]
    else:
        # Compact strip layout (1 or 2 real leads, 10s full width)
        strip_leads = pick_strip_leads(rule_key, height)
        rows_cfg = [[(ld, 0.0, 10.0)] for ld in strip_leads]

    nrows = len(rows_cfg)
    row_h = gh / nrows
    # Keep true 10 mm/mV unless row height is very tight (<22mm vertical)
    row_mm = row_h / px_per_mm
    mv_scale = min(1.0, max(0.55, (row_mm * 0.72) / 20.0)) if row_mm < 26.0 else 1.0

    for r_idx, segs in enumerate(rows_cfg):
        row_top = top_pad + r_idx * row_h
        row_bot = row_top + row_h
        y_base = row_top + row_h * 0.56
        draw_cal_pulse(draw, pad_x, y_base, px_per_mm, stroke_w)

        for c_idx, (ld, t0, t1) in enumerate(segs):
            i0 = int(round(t0 * fs))
            i1 = int(round(t1 * fs))
            seg_x0 = trace_x0 + t0 * 25.0 * px_per_mm
            if c_idx > 0:
                tick_h = max(8, int(row_h * 0.14))
                draw.line([(seg_x0, y_base - tick_h), (seg_x0, y_base + tick_h)], fill=SEP_COLOR, width=max(2, stroke_w - 1))
            samples = channels.get(ld)
            if samples:
                draw_trace_segment(draw, samples, fs, i0, i1, seg_x0, y_base, px_per_mm, mv_scale, row_top, row_bot, stroke_w)
            lbl = DISPLAY_LABELS.get(ld, ld)
            if nrows == 4 and r_idx == 3:
                lbl = "II"
            lx = seg_x0 + 6
            ly = row_top + 4
            draw.text((lx, ly), lbl, fill=LABEL_COLOR, font=font_lbl)

    # Subtle attribution & scale footer
    gain_label = "10 mm/mV" if mv_scale >= 0.99 else f"{round(10 * mv_scale, 1):g} mm/mV"
    foot_left = f"25 mm/s  {gain_label}"
    foot_right = f"PTB-XL #{ecg_id}  Wagner et al., PhysioNet, CC BY 4.0"
    fy = H - footer_h + max(2, int((footer_h - 16) * 0.3))
    draw.text((pad_x, fy), foot_left, fill=CREDIT_COLOR, font=font_cred)
    bbox = draw.textbbox((0, 0), foot_right, font=font_cred)
    rw = bbox[2] - bbox[0]
    if pad_x + rw + 160 < W:
        draw.text((W - pad_x - rw, fy), foot_right, fill=CREDIT_COLOR, font=font_cred)

    out_img = img.resize((width, height), Image.Resampling.LANCZOS)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out_img.save(out_path, format="WEBP", quality=85, method=4)


def main():
    plan_path = sys.argv[1]
    plan = json.loads(Path(plan_path).read_text(encoding="utf-8"))
    ptbxl_dir = Path(plan["ptbxlDir"])
    out_dir = Path(plan["outDir"])
    out_dir.mkdir(parents=True, exist_ok=True)

    rendered = 0
    for job in plan["jobs"]:
        rec_rel = job["record"]
        hea_path = ptbxl_dir / (rec_rel + ".hea")
        dat_path = ptbxl_dir / (rec_rel + ".dat")
        out_path = out_dir / job["file"]
        render_record(hea_path, dat_path, str(out_path), job["w"], job["h"], job["ecgId"], job.get("ruleKey", ""))
        rendered += 1
        if rendered % 100 == 0:
            print(f"Rendered {rendered}/{len(plan['jobs'])}", flush=True)
    print(f"Done: rendered {rendered} WebP files into {out_dir}")


if __name__ == "__main__":
    main()
