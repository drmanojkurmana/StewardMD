"""tools/mascot/video-sheets.py: cut a character video (one locked-camera take, flat green screen, every action back
to a neutral pose between) into one sprite sheet per action, for pack.py. The spec's "video" block says how:
  "video": {"crop": [x, y, w, h], "scale": 0.5, "fps": 24}   frame crop in the video's pixels (keep the generator's
                                                            watermark out), then a scale for the phone
  per action: "frames": [first, last]                        1-based video frame numbers, inclusive
Writes <out>/<action>.png (a grid of the frames) and fills each action's "sheet" / "grid" / "count" in a copy of the
spec at <out>/spec.json, which pack.py then builds:
  uv run --with pillow python -I tools/mascot/video-sheets.py tools/mascot/gojo.json <video.mp4> <work dir>
  uv run --with pillow python tools/mascot/pack.py <work dir>/spec.json --src <work dir> --out <pack dir> --report
Needs ffmpeg and Pillow."""
import json, math, os, subprocess, sys, tempfile
from PIL import Image

spec_p, video, out = sys.argv[1:4]
spec = json.load(open(spec_p)); v = spec["video"]
os.makedirs(out, exist_ok=True)
tmp = tempfile.mkdtemp()
x, y, w, h = v["crop"]; sw, sh = round(w * v.get("scale", 1) / 2) * 2, round(h * v.get("scale", 1) / 2) * 2
subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-an", "-vf", "crop=%d:%d:%d:%d,scale=%d:%d:flags=lanczos" % (w, h, x, y, sw, sh),
                os.path.join(tmp, "%04d.png")], check=True)
for name, act in spec["actions"].items():
    a, b = act["frames"]
    ims = [Image.open(os.path.join(tmp, "%04d.png" % i)).convert("RGB") for i in range(a, b + 1)]
    cols = math.ceil(math.sqrt(len(ims))); rows = math.ceil(len(ims) / cols)
    sheet = Image.new("RGB", (cols * sw, rows * sh), ims[0].getpixel((4, 4)))
    for i, im in enumerate(ims): sheet.paste(im, ((i % cols) * sw, (i // cols) * sh))
    sheet.save(os.path.join(out, name + ".png"))
    act.update({"sheet": name + ".png", "grid": [cols, rows], "count": len(ims)})
    print("%-7s %3d frames  %4.2f s" % (name, len(ims), len(ims) / v.get("fps", 24)))
json.dump(spec, open(os.path.join(out, "spec.json"), "w"), indent=1)
