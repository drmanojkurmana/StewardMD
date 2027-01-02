"""tools/mascot/preview.py: a pack's preview (owner 2026-12-01: "preview at study buddy to see and select each
model"): one small animated WebP the Study buddy sheet shows BEFORE the download: his idle, a right answer and his
power move, each frame stood on his shoes as the app does, so the student sees how he moves.
  uv run --with pillow python -I tools/mascot/preview.py <pack dir>     (needs manifest.json + idle/right/power atlases)
Writes <pack dir>/preview.webp (lossy, ~0.5 MB: it is a look, not the pack)."""
import json, os, sys
from PIL import Image

d = sys.argv[1]; m = json.load(open(os.path.join(d, "manifest.json")))
CW, CH, FH = 300, 360, 210            # canvas; his standing height in it (shown ~150 px tall at 2x to 3x)
FX, FY = CW / 2, CH - 75               # where his shoes stand
idle = m["actions"]["idle"]; f0 = idle["feet"][0]
SHOE = f0[2] * FH / (f0[1])            # shoe width that makes idle frame 1 about FH tall (shoe bottom to cell top)

def frames(name, count=None):
    a = m["actions"].get(name)
    if not a: return []
    at = Image.open(os.path.join(d, a["file"])).convert("RGBA"); g = a.get("gutter", 0)
    order = a.get("order") or list(range(a["frames"]))
    step = 2 if a.get("rt") else 1     # a 24 fps video pack: every other frame, held twice as long
    out = []
    for i in order[: count or len(order)][::step]:
        c, r = i % a["cols"], i // a["cols"]; f = a["feet"][i] if i < len(a["feet"]) else a["feet"][0]
        cell = at.crop((c * (a["w"] + g), r * (a["h"] + g), c * (a["w"] + g) + a["w"], r * (a["h"] + g) + a["h"]))
        s = SHOE / f[2]; w, h = max(1, round(a["w"] * s)), max(1, round(a["h"] * s))
        im = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        cs = cell.resize((w, h), Image.LANCZOS)
        im.paste(cs, (round(FX - f[0] * s), round(FY - f[1] * s)), cs)   # paste with its own alpha: works past the edges
        out.append((im, a["ms"] * step))
    return out

seq = frames("idle", 16) + frames("right") + frames("idle", 8) + frames("power")
ims = [x[0] for x in seq]; durs = [max(40, int(x[1])) for x in seq]
durs[-1] += 600                         # a beat on the last frame before it loops
out = os.path.join(d, "preview.webp")
ims[0].save(out, save_all=True, append_images=ims[1:], duration=durs, loop=0, quality=72, method=4, lossless=False)
print(m["id"], len(ims), "frames", round(sum(durs) / 1000, 1), "s", round(os.path.getsize(out) / 1024), "KB")
