"""tools/mascot/cinema.py: a character's full-screen celebration (a cinematic video on a green screen: camera moves,
effects fill the frame) -> one video the app overlays on the question at 5, 10, 15... in a row.
Owner 2026-11-29: "Add to Zenitsu power move when 5 bits are correct. Celebrations".

  uv run --with pillow python -I tools/mascot/cinema.py <video.mp4> <out dir> [--scale 1] [--wm x0,y0,x1,y1] [--report]

Keys every frame on greenness (g - max(r, b): clear above 70, solid below 25), unmixes the screen out of soft pixels
(glows, lightning), despills, paints the generator's watermark box clear, then writes cinema.mp4: a plain H.264 video
twice the height, the PREMULTIPLIED colour on top and the alpha as grey below. The app recombines the halves in WebGL
(prep-mascot-pack.js). Why not a video with its own alpha: HEVC-with-alpha drew an opaque white wall over the question
on the owner's iPad (2026-12-01); a plain H.264 plays the same on every WebView. Needs ffmpeg with libx264."""
import argparse, glob, json, os, shutil, subprocess, sys, tempfile
from PIL import Image, ImageChops, ImageMath

ap = argparse.ArgumentParser()
ap.add_argument("video"); ap.add_argument("out")
ap.add_argument("--scale", type=float, default=1.0); ap.add_argument("--wm", default="570,1130,630,1190")
ap.add_argument("--crf", default="20"); ap.add_argument("--report", action="store_true")
# --audio: keep the video's own sound (AAC); --beats-gap/--beats-most: denser haptics for a film that hits often
ap.add_argument("--audio", action="store_true"); ap.add_argument("--beats-gap", type=int, default=1200); ap.add_argument("--beats-most", type=int, default=5)
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
tmp = tempfile.mkdtemp(); src, key, stk = os.path.join(tmp, "s"), os.path.join(tmp, "k"), os.path.join(tmp, "st"); os.makedirs(src); os.makedirs(key); os.makedirs(stk)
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
    # the stacked frame: premultiplied colour (clear = black, so edges never fringe) over the alpha as grey
    pm = Image.merge("RGB", [ImageChops.multiply(ch, o.getchannel("A")) for ch in o.convert("RGB").split()])
    st = Image.new("RGB", (o.width, o.height * 2)); st.paste(pm, (0, 0)); st.paste(o.getchannel("A").convert("RGB"), (0, o.height))
    st.save(os.path.join(stk, os.path.basename(f)))
first = Image.open(os.path.join(key, os.path.basename(fs[0])))
mp4 = os.path.join(a.out, "cinema.mp4")
snd = ["-i", a.video, "-map", "0:v", "-map", "1:a?", "-c:a", "aac", "-b:a", "128k", "-shortest"] if a.audio else ["-an"]
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "24", "-i", os.path.join(stk, "%04d.png")] + snd + ["-c:v", "libx264", "-preset", "slow",
                "-crf", a.crf, "-pix_fmt", "yuv420p", "-profile:v", "high", "-tune", "film", "-movflags", "+faststart", mp4], check=True)
meta = {"w": first.width, "h": first.height, "frames": len(fs), "fps": 24, "stacked": True, "bytes": os.path.getsize(mp4)}
if a.report:
    # SSIM of what the app shows (decoded halves recombined, on the app background) against the keyed frames
    dec = os.path.join(tmp, "d"); os.makedirs(dec)
    subprocess.run(["ffmpeg", "-v", "error", "-i", mp4, os.path.join(dec, "%04d.png")], check=True)
    fa, fb = os.path.join(tmp, "fa"), os.path.join(tmp, "fb"); os.makedirs(fa); os.makedirs(fb)
    for f in sorted(glob.glob(os.path.join(key, "*.png"))):
        n = os.path.basename(f); im = Image.open(f).convert("RGBA"); bg = Image.new("RGBA", im.size, (7, 19, 24, 255)); bg.alpha_composite(im); bg.convert("RGB").save(os.path.join(fa, n))
        d = Image.open(os.path.join(dec, n)).convert("RGB"); w, h = d.width, d.height // 2
        col, al = d.crop((0, 0, w, h)), d.crop((0, h, w, 2 * h)).convert("L")
        # premultiplied over the background: C = P + (1 - a) * B
        inv = al.point(lambda v: 255 - v); bgc = Image.new("RGB", (w, h), (7, 19, 24))
        out = ImageChops.add(col, Image.merge("RGB", [ImageChops.multiply(c, inv) for c in bgc.split()]))
        out.save(os.path.join(fb, n))
    r = subprocess.run(["ffmpeg", "-v", "info", "-framerate", "24", "-i", os.path.join(fa, "%04d.png"), "-framerate", "24", "-i", os.path.join(fb, "%04d.png"),
                        "-lavfi", "[0][1]ssim", "-f", "null", "-"], capture_output=True, text=True).stderr
    meta["ssim"] = float([l for l in r.splitlines() if "SSIM" in l][-1].split("All:")[1].split()[0])
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beats import beats as find_beats
meta["beats"] = find_beats(a.video, gap_ms=a.beats_gap, most=a.beats_most)
if a.audio: meta["sound"] = True   # the strikes, for the haptics (tools/mascot/beats.py)
meta["ms"] = round(len(fs) * 1000 / 24)
json.dump(meta, open(os.path.join(a.out, "cinema.json"), "w"))
shutil.rmtree(tmp, ignore_errors=True)   # thousands of full-size frames: never leave them behind
print(meta)
