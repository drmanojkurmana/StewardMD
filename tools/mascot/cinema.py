"""tools/mascot/cinema.py: a character's full-screen celebration (a cinematic video on a green screen: camera moves,
effects fill the frame) -> transparent videos the app overlays on a 5-in-a-row streak and a perfect set.
Owner 2026-11-29: "Add to Zenitsu power move when 5 bits are correct. Celebrations".

  uv run --with pillow python -I tools/mascot/cinema.py <video.mp4> <out dir> [--scale 0.75] [--wm x0,y0,x1,y1]

Keys every frame on greenness (g - max(r, b): clear above 70, solid below 25), unmixes the screen out of soft pixels
(glows, lightning), despills, paints the generator's watermark box clear, then encodes two files the WebViews play with
transparency: cinema.webm (VP9 + alpha: Android) and cinema.mp4 (HEVC + alpha, hvc1: iOS). Needs ffmpeg with libvpx-vp9
and hevc_videotoolbox (macOS)."""
import argparse, glob, json, os, subprocess, tempfile
from PIL import Image, ImageChops, ImageMath

ap = argparse.ArgumentParser()
ap.add_argument("video"); ap.add_argument("out")
ap.add_argument("--scale", type=float, default=0.75); ap.add_argument("--wm", default="570,1130,630,1190")
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
tmp = tempfile.mkdtemp(); src, key = os.path.join(tmp, "s"), os.path.join(tmp, "k"); os.makedirs(src); os.makedirs(key)
subprocess.run(["ffmpeg", "-v", "error", "-i", a.video, "-an", os.path.join(src, "%04d.png")], check=True)
wm = [int(v) for v in a.wm.split(",")]
fs = sorted(glob.glob(os.path.join(src, "*.png")))
for f in fs:
    im = Image.open(f).convert("RGB")
    bg = im.getpixel((8, 8))
    im.paste(bg, tuple(wm))                                  # the watermark box: screen colour, keyed out below
    R, G, B = im.split()
    gd = ImageChops.subtract(G, ImageChops.lighter(R, B))
    A = gd.point(lambda v: 255 if v <= 25 else 0 if v >= 70 else int(255 * (70 - v) / 45))
    # unmix the screen out of soft pixels: C = a*F + (1-a)*B  ->  F = (C*255 - (255-a)*B) / a
    out = []
    ev = getattr(ImageMath, "lambda_eval", None)
    for c, b in zip((R, G, B), bg):
        if ev: out.append(ev(lambda e: e["convert"](e["min"](e["max"]((e["c"] * 255 - (255 - e["a"]) * b) / e["max"](e["a"], 1), 0), 255), "L"), c=c, a=A))
        else: out.append(ImageMath.eval("convert(min(max((c*255-(255-a)*%d)/max(a,1),0),255),'L')" % b, c=c, a=A))
    R2, G2, B2 = out
    G2 = ImageChops.darker(G2, ImageChops.lighter(R2, B2))   # despill
    o = Image.merge("RGBA", (R2, G2, B2, A))
    if a.scale != 1: o = o.resize((round(o.width * a.scale / 2) * 2, round(o.height * a.scale / 2) * 2), Image.LANCZOS)
    o.save(os.path.join(key, os.path.basename(f)))
first = Image.open(os.path.join(key, os.path.basename(fs[0])))
pat = os.path.join(key, "%04d.png")
webm, mp4 = os.path.join(a.out, "cinema.webm"), os.path.join(a.out, "cinema.mp4")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "24", "-i", pat, "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p",
                "-crf", "32", "-b:v", "0", "-row-mt", "1", "-auto-alt-ref", "0", webm], check=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "24", "-i", pat, "-c:v", "hevc_videotoolbox", "-alpha_quality", "0.75",
                "-q:v", "50", "-allow_sw", "1", "-tag:v", "hvc1", "-pix_fmt", "bgra", "-movflags", "+faststart", mp4], check=True)
meta = {"w": first.width, "h": first.height, "frames": len(fs), "fps": 24, "webm": os.path.getsize(webm), "mp4": os.path.getsize(mp4)}
json.dump(meta, open(os.path.join(a.out, "cinema.json"), "w"))
print(meta)
