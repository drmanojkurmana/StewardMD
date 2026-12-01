"""tools/mascot/beats.py: where a celebration video's strikes are (the haptic beats, ms): the frames where its light
jumps most (flashes, lightning, slashes), at least 1.2 s apart, up to 5. Light = the non-green part's brightness, so the
green screen does not count.
  uv run --with pillow python -I tools/mascot/beats.py <video.mp4>     prints a JSON list of ms"""
import glob, json, os, subprocess, sys, tempfile
from PIL import Image, ImageChops, ImageStat

def beats(video, fps=24, gap_ms=1200, most=5):
    tmp = tempfile.mkdtemp()
    subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-an", "-vf", "scale=160:-2", os.path.join(tmp, "%04d.png")], check=True)
    light = []
    for f in sorted(glob.glob(os.path.join(tmp, "*.png"))):
        R, G, B = Image.open(f).convert("RGB").split()
        mask = ImageChops.subtract(G, ImageChops.lighter(R, B)).point(lambda v: 255 if v < 40 else 0)   # not green screen
        lum = ImageChops.multiply(Image.merge("RGB", (R, G, B)).convert("L"), mask)
        light.append(ImageStat.Stat(lum).mean[0])
    jump = [max(0.0, light[i] - light[max(0, i - 3)]) for i in range(len(light))]   # rise over ~1/8 s
    order = sorted(range(len(jump)), key=lambda i: -jump[i]); picked = []
    for i in order:
        ms = round(i * 1000 / fps)
        if jump[i] <= 0 or len(picked) >= most: break
        if all(abs(ms - p) >= gap_ms for p in picked): picked.append(ms)
    import shutil; shutil.rmtree(tmp, ignore_errors=True)
    return sorted(picked)

if __name__ == "__main__":
    print(json.dumps(beats(sys.argv[1])))
