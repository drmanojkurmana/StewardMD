"""tools/mascot/spec-from-sheets.py: write a pack spec from an unzipped "<Name>-PrepNucleus-All-11-Actions" folder (the
owner's image-generator delivery: NN-<action>/ folders, each with one *-NN-frames.png sheet on a flat background) and
copy the sheets, renamed by action, to a sources folder outside the repo.

  python3 -I tools/mascot/spec-from-sheets.py <Name> <unzipped dir> <sources dir> [--grid 6] [--ms 83]

Folder number -> action: 01 idle (loop), 02 right, 03 streak, 04 wrong, 05 slump, 06 tense (loop), 07 panic (loop),
08 timeup, 09 newq, 10 hello, 11 power, 12 sleep (if present; needs loopFrom/loopTo set by hand). One-shot actions get
hold "auto": pack.py finds each action's peak from its frames (held a little; the haptic lands there)."""
import argparse, glob, json, os, shutil

ACTS = {"01": "idle", "02": "right", "03": "streak", "04": "wrong", "05": "slump", "06": "tense", "07": "panic",
        "08": "timeup", "09": "newq", "10": "hello", "11": "power", "12": "sleep"}
ap = argparse.ArgumentParser()
ap.add_argument("name"); ap.add_argument("src"); ap.add_argument("dest")
ap.add_argument("--grid", type=int, default=6); ap.add_argument("--ms", type=int, default=83)
a = ap.parse_args()
cid = a.name.lower()
os.makedirs(a.dest, exist_ok=True)
spec = {"id": cid, "name": a.name, "version": 1,
        "_sources": "Owner's image-generator sheets (%dx%d grid, flat background), kept outside the repo: %s" % (a.grid, a.grid, a.dest.replace(os.path.expanduser("~"), "~")),
        "actions": {}}
for num, act in ACTS.items():
    sheets = [f for f in glob.glob(os.path.join(a.src, num + "-*", "*.png")) if "/frames/" not in f]
    if not sheets:
        assert act == "sleep", "missing %s (%s-*/)" % (act, num)
        continue
    assert len(sheets) == 1, (act, sheets)
    shutil.copy(sheets[0], os.path.join(a.dest, act + ".png"))
    d = {"sheet": act + ".png", "grid": [a.grid, a.grid], "align": "sheet", "keyEdge": 0, "keyCorner": 0, "ms": a.ms}
    if act in ("idle", "tense", "panic"): d["loop"] = True
    elif act != "sleep": d["hold"] = "auto"
    spec["actions"][act] = d
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), cid + ".json")
json.dump(spec, open(out, "w"), indent=1)
print(a.name, len(spec["actions"]), "actions ->", out)
