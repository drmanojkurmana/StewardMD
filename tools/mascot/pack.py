"""tools/mascot/pack.py: build a downloadable mascot pack (R2) from image-generator sprite sheets.

Owner 2026-11-29: "best quality possible compression, no compromise in quality of character", "downloadable on click
selection (will stay in R2)". So frames are never resized here: each one keeps the generator's own pixels, and the
phone scales once, on screen. Per action:
  1. slice the sheet into cells (an even grid, or explicit boxes for irregular sheets),
  2. cut the figure out (macOS Vision, tools/mascot/cutout.swift) and add back the effects that float free of him
     (sparkles, rings, sweat, z's) with a colour key on the sheet's flat background; corners are skipped (frame
     numbers) and so is a thin edge band (panel borders),
  3. measure his shoes (centre x, bottom y, width) per frame: on one frame for the whole sheet ("sheet", keeps jumps and
     sits) or on each row's standing frame ("row", for sheets the generator re-zoomed row by row),
  4. crop every frame of the action to one shared box (the union of what is drawn), lay them out in a grid atlas with a
     transparent gutter, and encode it.
The manifest says, per frame, where his shoes are in the atlas cell and how wide they are, so the app lines every
frame up on the same spot at the same size without any of it being resampled here.

Run (python 3.9+, Pillow, cwebp on PATH, macOS 14+ for Vision):
  uv run --with pillow python tools/mascot/pack.py tools/mascot/gojo.json --src <dir with the sheets> --out <dir>
Encoding: see ENC below; --report prints SSIM / PSNR of the encoded atlas against the lossless one.
"""
import argparse, hashlib, json, os, shutil, subprocess, sys, tempfile
from PIL import Image, ImageChops, ImageMath, ImageStat

HERE = os.path.dirname(os.path.abspath(__file__))
GUTTER = 2      # transparent px between atlas cells: the phone's filtering never bleeds a neighbour in
MAX_W = 4096    # atlas width limit (WebP allows 16383; 4096 stays inside every WebView's texture limit)

# cwebp settings. Chosen with --report (2026-11-29): see the README in this folder for the measurements.
ENC = ["-near_lossless", "60", "-z", "9", "-mt"]


def cutout_bin():
    exe = os.path.join(HERE, ".cutout")
    src = os.path.join(HERE, "cutout.swift")
    if not os.path.exists(exe) or os.path.getmtime(exe) < os.path.getmtime(src):
        subprocess.run(["swiftc", "-O", src, "-o", exe], check=True)
    return exe


def bg_of(rgb):
    """The cell's flat background: median of five points away from the figure."""
    w, h = rgb.size
    pts = [(int(w * .06), int(h * .4)), (int(w * .94), int(h * .4)), (int(w * .5), int(h * .05)), (int(w * .3), int(h * .95)), (int(w * .7), int(h * .95))]
    cs = [rgb.getpixel(p) for p in pts]
    return tuple(sorted(c[i] for c in cs)[2] for i in range(3))


def key_alpha(rgb, lifted, edge=.05, corner=.2, despill=False, green=False):
    """Final alpha = max(Vision's figure mask, colour key against the background). Key: 0 below a sum-of-channel
    distance of 30, opaque above 150, a ramp between (soft glows stay soft). Corners and an edge band: Vision only.
    Whole-image Pillow operations (a 512 px, 36-frame sheet is too slow pixel by pixel in Python)."""
    w, h = rgb.size
    bg = bg_of(rgb)
    r, g, b = ImageChops.difference(rgb, Image.new("RGB", (w, h), bg)).split()
    ev = getattr(ImageMath, "lambda_eval", None)
    if ev:
        k = ev(lambda a: a["convert"](a["min"](a["max"]((a["r"] + a["g"] + a["b"] - 30) * 255 / 120, 0), 255), "L"), r=r, g=g, b=b)
    else:
        k = ImageMath.eval("convert(min(max((r+g+b-30)*255/120,0),255),'L')", r=r, g=g, b=b)
    m, cx, cy = int(w * edge), int(w * corner), int(h * corner)
    if m:
        for box in [(0, 0, w, m), (0, h - m, w, h), (0, 0, m, h), (w - m, 0, w, h)]: k.paste(0, box)
    if corner:
        for box in [(0, 0, cx, cy), (w - cx, 0, w, cy), (0, h - cy, cx, h), (w - cx, h - cy, w, h)]: k.paste(0, box)
    A = ImageChops.lighter(lifted.getchannel("A"), k)
    if green:
        # a real green screen is shaded and noisy (video), so the distance key above picks up haze. Key on how green a
        # pixel is instead: g - max(r, b) is ~85 on the screen and <= 0 on him (white, black, skin, purple, cyan glows);
        # clear above 70, solid below 25, a ramp between for soft edges and glows.
        R0, G0, B0 = rgb.split(); mx = ImageChops.lighter(R0, B0)
        gd = ImageChops.subtract(G0, mx)   # clamps at 0
        A = gd.point(lambda v: 255 if v <= 25 else 0 if v >= 70 else int(255 * (70 - v) / 45))
    # Unmix the sheet's background from every see-through pixel (glows, sparkles, soft edges): the sheet shows
    # C = a*F + (1-a)*B, so F = (C - (1-a)*B) / a. Without this a glow keeps the navy it was drawn on and looks muddy
    # on the light theme. Opaque pixels are unchanged.
    def unmix(c, bgc):
        if ev:
            return ev(lambda e: e["convert"](e["min"](e["max"]((e["c"] * 255 - (255 - e["a"]) * bgc) / e["max"](e["a"], 1), 0), 255), "L"), c=c, a=A)
        return ImageMath.eval("convert(min(max((c*255-(255-a)*%d)/max(a,1),0),255),'L')" % bgc, c=c, a=A)
    R, G, B = [unmix(ch, bgc) for ch, bgc in zip(rgb.split(), bg)]
    # green screen: the screen's light spills onto his edges; green above max(red, blue) is spill, never his colour
    if despill: G = ImageChops.darker(G, ImageChops.lighter(R, B))
    im = Image.merge("RGB", [R, G, B]).convert("RGBA"); im.putalpha(A)
    return im


def auto_peak(frames):
    """1-based frame that differs most from frame 1 (the action's peak), by mean absolute change of the drawn image."""
    def flat(f):
        bg = Image.new("RGBA", f.size, (11, 21, 32, 255)); bg.alpha_composite(f); return bg.convert("L")
    f0 = flat(frames[0]); best, at = -1, 1
    for i, f in enumerate(frames[1:], 2):
        d = ImageStat.Stat(ImageChops.difference(f0, flat(f))).mean[0]
        if d > best: best, at = d, i
    return at


def feet(alpha):
    """Shoes = the lowest opaque band of Vision's mask: (centre x, bottom y, width)."""
    a = alpha.point(lambda v: 255 if v > 128 else 0)
    bb = a.getbbox()
    if not bb: return None
    band = a.crop((0, max(0, bb[3] - int(alpha.height * 0.04)), alpha.width, bb[3])).getbbox()
    return ((band[0] + band[2]) / 2.0, float(bb[3]), float(band[2] - band[0]))


def cells_of(sheet, act):
    """Cell boxes in frame order (left to right, top to bottom)."""
    if "boxes" in act:
        return [tuple(b) for b in act["boxes"]]
    cols, rows = act["grid"]
    cw, ch = sheet.width // cols, sheet.height // rows
    return [(c * cw, r * ch, (c + 1) * cw, (r + 1) * ch) for r in range(rows) for c in range(cols)][: act.get("count", act.get("frames") if isinstance(act.get("frames"), int) else cols * rows)]


def build_action(name, act, src_dir, tmp, cut, shared=None):
    frames, lifts = [], []
    sheets = act["sheet"] if isinstance(act["sheet"], list) else [act["sheet"]]
    for si, sname in enumerate(sheets):
        sheet = Image.open(os.path.join(src_dir, sname)).convert("RGB")
        a2 = dict(act)
        if isinstance(act.get("boxes"), list) and isinstance(act["boxes"][0][0], list):
            a2["boxes"] = act["boxes"][si]            # one box list per sheet
        for i, box in enumerate(cells_of(sheet, a2)):
            cell = sheet.crop(box)
            p_in, p_out = os.path.join(tmp, "%s_%d_%02d.png" % (name, si, i)), os.path.join(tmp, "%s_%d_%02d_o.png" % (name, si, i))
            cell.save(p_in)
            subprocess.run([cut, p_in, p_out], check=True, capture_output=True)
            lifted = Image.open(p_out).convert("RGBA")
            lifts.append(lifted.getchannel("A"))
            # keyEdge / keyCorner: sheets with panel borders or frame numbers need them (defaults); clean sheets set 0
            frames.append(key_alpha(cell, lifted, act.get("keyEdge", .05), act.get("keyCorner", .2), act.get("despill", False), act.get("key") == "green"))
    # shoes per frame, by the action's alignment rule
    cols = act.get("grid", [5, 0])[0]
    measured = [feet(a) for a in lifts]
    if act.get("align") == "row":
        anchors = []
        for i in range(len(frames)):
            r0 = i // cols * cols
            row = [f for f in measured[r0:r0 + cols] if f]
            wide = max(row, key=lambda f: f[2])
            anchors.append((wide[0], max(f[1] for f in row), wide[2]))
    elif act.get("align") == "frame":
        # every frame on its own shoes; a frame whose shoe band is off (an effect at shoe level) borrows its neighbour's
        ws = sorted(f[2] for f in measured if f); med = ws[len(ws) // 2]
        good = [k for k, f in enumerate(measured) if f and abs(f[2] - med) < med * 0.15]
        anchors = [measured[k] if k in good else measured[min(good, key=lambda g: abs(g - k))] for k in range(len(frames))]
    elif shared is not None:
        # one camera for the whole video: every action stands on the first action's shoes (idle, frame 1), so his size
        # and spot never change between actions
        if "feet" not in shared: shared["feet"] = measured[0]
        anchors = [shared["feet"]] * len(frames)
    else:
        anchors = [measured[0]] * len(frames)
    # one crop box for the whole action: the union of everything drawn (alpha > 4), so frames stay registered
    box = None
    for f in frames:
        b = f.getchannel("A").point(lambda v: 255 if v > 4 else 0).getbbox()
        if b: box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    box = (max(0, box[0] - 2), max(0, box[1] - 2), box[2] + 2, box[3] + 2)
    cw, ch = box[2] - box[0], box[3] - box[1]
    per_row = max(1, min(len(frames), (MAX_W + GUTTER) // (cw + GUTTER)))
    nrows = (len(frames) + per_row - 1) // per_row
    atlas = Image.new("RGBA", (per_row * (cw + GUTTER) - GUTTER, nrows * (ch + GUTTER) - GUTTER), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        atlas.paste(f.crop(box), ((i % per_row) * (cw + GUTTER), (i // per_row) * (ch + GUTTER)))
    meta = {
        "frames": len(frames), "cols": per_row, "w": cw, "h": ch, "gutter": GUTTER,
        # shoe anchor per frame, in the cropped cell's pixels: [x, y, shoe width]
        "feet": [[round(a[0] - box[0], 1), round(a[1] - box[1], 1), round(a[2], 1)] for a in anchors],
        "ms": act.get("ms", 110), "loop": bool(act.get("loop")),
    }
    if act.get("pingpong"): meta["order"] = list(range(len(frames))) + list(range(len(frames) - 2, 0, -1))
    if act.get("rt"): meta["rt"] = True   # a video's own timing: the player neither speeds it up nor holds a peak
    if act.get("hold") == "auto":   # peak found from the frames: held a little, and the haptic lands on it
        pk = auto_peak(frames); meta["beat"] = pk
        if not act.get("rt"): meta["hold"] = [max(1, pk - 1), min(len(frames), pk + 1)]
    elif act.get("hold"): meta["hold"] = act["hold"]
    if act.get("beat"): meta["beat"] = act["beat"]   # frame (1-based) where the action's haptic lands; else hold[0]
    if act.get("loopFrom"): meta["loopFrom"] = act["loopFrom"]; meta["loopTo"] = act["loopTo"]
    return atlas, meta


def encode(png, webp, args):
    subprocess.run(["cwebp", "-quiet"] + args + [png, "-o", webp], check=True)


def quality(ref_png, webp, tmp):
    """SSIM / PSNR of the encoded atlas against the lossless one, both laid on the app's background (#071318),
    which is how the eye sees them; transparent pixels otherwise count."""
    def flat(p, out):
        im = Image.open(p).convert("RGBA"); bg = Image.new("RGBA", im.size, (7, 19, 24, 255)); bg.alpha_composite(im)
        bg.convert("RGB").save(out)
    a, b = os.path.join(tmp, "qa.png"), os.path.join(tmp, "qb.png")
    flat(ref_png, a); flat(webp, b)
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", a, "-i", b, "-lavfi", "[0][1]ssim;[0][1]psnr", "-f", "null", "-"], capture_output=True, text=True).stderr
    ssim = [l for l in r.splitlines() if "SSIM" in l][-1].split("All:")[1].split()[0]
    psnr = [l for l in r.splitlines() if "PSNR" in l][-1].split("average:")[1].split()[0]
    return float(ssim), psnr


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("spec"); ap.add_argument("--src", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--only", help="comma list of actions"); ap.add_argument("--report", action="store_true")
    ap.add_argument("--enc", help="override cwebp args (space separated)")
    a = ap.parse_args()
    spec = json.load(open(a.spec))
    enc = a.enc.split() if a.enc else ENC
    os.makedirs(a.out, exist_ok=True)
    tmp = tempfile.mkdtemp(); cut = cutout_bin()
    man = {"id": spec["id"], "name": spec["name"], "version": spec["version"], "actions": {}}
    total = 0; shared = {} if "video" in spec else None
    for name, act in spec["actions"].items():
        if a.only and name not in a.only.split(","): continue
        atlas, meta = build_action(name, act, a.src, tmp, cut, shared)
        png = os.path.join(tmp, name + ".png"); atlas.save(png)
        w = os.path.join(tmp, name + ".webp"); encode(png, w, enc)
        h = hashlib.sha256(open(w, "rb").read()).hexdigest()[:10]
        fn = "%s.%s.webp" % (name, h)          # content-addressed: a changed atlas is a new key, so caches never go stale
        shutil.copy(w, os.path.join(a.out, fn))
        meta["file"] = fn; meta["bytes"] = os.path.getsize(w)
        total += meta["bytes"]
        line = "%-8s %2d frames  cell %dx%d  atlas %dx%d  %7.1f KB" % (name, meta["frames"], meta["w"], meta["h"], atlas.width, atlas.height, meta["bytes"] / 1024)
        if a.report:
            s, p = quality(png, w, tmp); meta["ssim"] = s
            line += "  SSIM %.5f  PSNR %s dB" % (s, p)
        print(line, flush=True)
        man["actions"][name] = meta
    man["bytes"] = total
    # the picker's thumbnail (shown before the download): idle frame 1, 168 px tall (56 px at 3x), same encoder
    if "idle" in man["actions"]:
        m = man["actions"]["idle"]
        first = Image.open(os.path.join(a.out, m["file"])).convert("RGBA").crop((0, 0, m["w"], m["h"]))
        t = first.resize((round(m["w"] * 168 / m["h"]), 168), Image.LANCZOS)
        tp = os.path.join(tmp, "thumb.png"); t.save(tp); encode(tp, os.path.join(a.out, "thumb.webp"), enc)
    json.dump(man, open(os.path.join(a.out, "manifest.json"), "w"), indent=1)
    print("total %.1f KB" % (total / 1024))
    shutil.rmtree(tmp, ignore_errors=True)
    assert man["actions"], "no actions built"


if __name__ == "__main__":
    main()
