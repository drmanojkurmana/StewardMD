"""tools/mascot/cinema.py: a character's full-screen celebration (a cinematic video on a green screen: camera moves,
effects fill the frame) -> transparent videos the app overlays on a 5-in-a-row streak and a perfect set.
Owner 2026-11-29: "Add to Zenitsu power move when 5 bits are correct. Celebrations".

  uv run --with pillow python -I tools/mascot/cinema.py <video.mp4> <out dir> [--scale 0.75] [--wm x0,y0,x1,y1]

Keys every frame on greenness (g - max(r, b): clear above 70, solid below 25), unmixes the screen out of soft pixels
(glows, lightning), despills, paints the generator's watermark box clear, then encodes two files the WebViews play with
transparency: cinema.webm (VP9 + alpha: Android) and cinema.mp4 (HEVC + alpha, hvc1: iOS). Needs ffmpeg with libvpx-vp9
and hevc_videotoolbox (macOS)."""
import argparse, glob, json, os, shutil, subprocess, sys, tempfile
from PIL import Image, ImageChops, ImageMath

ap = argparse.ArgumentParser()
ap.add_argument("video"); ap.add_argument("out")
# owner 2026-12-01 "increase quality": the video's own pixels (scale 1) and a high-quality encode by default
ap.add_argument("--scale", type=float, default=1.0); ap.add_argument("--wm", default="570,1130,630,1190")
# the generator's own video is ~5 Mbps: more than its bitrate adds size, not detail (owner: quality, size kept low)
# chosen 2026-12-01 by eye on the lightning edges: 6 Mbps went blocky round the glows; 9 Mbps holds them
ap.add_argument("--crf", default="27"); ap.add_argument("--kbps", default="9000"); ap.add_argument("--q", default="58"); ap.add_argument("--report", action="store_true")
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
                "-crf", a.crf, "-b:v", a.kbps + "k", "-row-mt", "1", "-auto-alt-ref", "0", webm], check=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "24", "-i", pat, "-c:v", "hevc_videotoolbox", "-alpha_quality", "0.9",
                "-q:v", a.q, "-allow_sw", "1", "-tag:v", "hvc1", "-pix_fmt", "bgra", "-movflags", "+faststart", mp4], check=True)
meta = {"w": first.width, "h": first.height, "frames": len(fs), "fps": 24, "webm": os.path.getsize(webm), "mp4": os.path.getsize(mp4)}
if a.report:
    # SSIM of the decoded VP9 (alpha too) against the keyed frames, both laid on the app background, as pack.py does
    dec = os.path.join(tmp, "d"); os.makedirs(dec)
    subprocess.run(["ffmpeg", "-v", "error", "-c:v", "libvpx-vp9", "-i", webm, os.path.join(dec, "%04d.png")], check=True)
    def flat(src, dst):
        for f in sorted(glob.glob(os.path.join(src, "*.png"))):
            im = Image.open(f).convert("RGBA"); bg = Image.new("RGBA", im.size, (7, 19, 24, 255)); bg.alpha_composite(im); bg.convert("RGB").save(os.path.join(dst, os.path.basename(f)))
    fa, fb = os.path.join(tmp, "fa"), os.path.join(tmp, "fb"); os.makedirs(fa); os.makedirs(fb); flat(key, fa); flat(dec, fb)
    r = subprocess.run(["ffmpeg", "-v", "info", "-framerate", "24", "-i", os.path.join(fa, "%04d.png"), "-framerate", "24", "-i", os.path.join(fb, "%04d.png"),
                        "-lavfi", "[0][1]ssim", "-f", "null", "-"], capture_output=True, text=True).stderr
    meta["ssim_webm"] = float([l for l in r.splitlines() if "SSIM" in l][-1].split("All:")[1].split()[0])
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beats import beats as find_beats
meta["beats"] = find_beats(a.video)   # the strikes, for the haptics (tools/mascot/beats.py)
meta["ms"] = round(len(fs) * 1000 / 24)
json.dump(meta, open(os.path.join(a.out, "cinema.json"), "w"))
shutil.rmtree(tmp, ignore_errors=True)   # thousands of full-size frames: never leave them behind
print(meta)
