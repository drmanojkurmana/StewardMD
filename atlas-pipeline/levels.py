#!/usr/bin/env python3
"""Name each vertebra (C1-L5) and each rib (1st-12th) in the whole-body living CT, in 2D and 3D.

WHY: the whole-body slice modules pinned every vertebra as just "Cervical / Thoracic / Lumbar
vertebra" and every rib as "Rib", although the expert masks behind them (TotalSegmentator dataset
s1045) are drawn one level at a time. The masks themselves are not in this checkout, but their 3D
surfaces are: atlas/3d carries one mesh per level (BODY_vertebrae_T7, BODY_rib_left_7, ...) in the
SAME frame as the ct-live-body-* slice planes ("planes and meshes coincide by construction",
body_merge.py). So a pin's level is read off the mesh it sits in.

The rule is strict, because a wrong level is worse than no level:
  * the pin's point (slice.q: top-left + x*u + y*v, as atlas.js qPoint) must be INSIDE exactly one
    level mesh of its own family (ray parity, at least 2 of 3 rays agree);
  * it must not be inside any other level mesh, and no other level's surface may come within
    MARGIN_MM of it (meshes are simplified, up to 5.6 mm off, so a pin near a joint stays generic);
  * sacrum pins are never touched (TotalSegmentator's S1 is part of the sacrum here).
A pin that fails stays on its generic structure and is listed by --check.

3D: each level gets its own canonical row (VERTEBRA_T7, RIB_7) with the BodyParts3D concept FMA
and parts, the living-CT parts, the whole-body parts and the Z-Anatomy parts (matched by their exact
level names: "Vertebra T7", "Seventh rib (left)"). Tapping T7 in 3D then names T7 and opens the CT
slice that shows it. The generic rows (THORACIC_VERTEBRA, RIB) keep every level's parts, so
searching "rib" still lights up all ribs; level rows carry `parent`.

This runs AFTER any importer (bp3d_import.py, body_merge.py, za_merge.py, living.py) has written the
manifest or the pins; it is idempotent.

Usage: python3 levels.py --check     # exit 1 if the shipped data is not what this would write
       python3 levels.py --write
"""
import argparse
import copy
import gzip
import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_REPO = os.path.dirname(_HERE)
OUT = os.path.join(_REPO, "atlas", "3d")
MODULES = ["ct-live-body-axial", "ct-live-body-coronal", "ct-live-body-sagittal"]
MARGIN_MM = 3.0
MESH_SRC = 2              # whole-body living CT (body_merge.py)

ORDW = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth",
        "eleventh", "twelfth"]
ORDN = {1: "1st", 2: "2nd", 3: "3rd"}


def _ordn(n):
    return ORDN.get(n, "%dth" % n)


def _vdef(tag, n):
    fam = {"C": "cervical", "T": "thoracic", "L": "lumbar"}[tag]
    lvl = "%s%d" % (tag, n)
    special = {
        "C1": "The first cervical vertebra (atlas) carries the skull. It has no body and no spinous process: "
              "an anterior and a posterior arch join two lateral masses, which hold the occipital condyles.",
        "C2": "The second cervical vertebra (axis) carries the dens, a peg rising from its body around which "
              "the atlas and the head turn.",
        "C7": "The seventh cervical vertebra (vertebra prominens) has a long spinous process that is not split "
              "in two and is usually the first one felt at the base of the neck.",
        "T1": "The first thoracic vertebra, where the neck meets the chest. Like every thoracic vertebra it "
              "carries facets for the heads of the ribs.",
        "T12": "The twelfth thoracic vertebra, the last to carry a rib (the 12th). Its lower joints are shaped "
               "like those of a lumbar vertebra.",
        "L1": "The first lumbar vertebra. In adults the spinal cord usually ends near the L1-L2 level.",
        "L5": "The fifth lumbar vertebra, the largest of the column. It sits on the sacrum at the "
              "lumbosacral joint.",
    }
    if lvl in special:
        return special[lvl]
    gen = {"C": "Cervical vertebrae have small bodies and a hole in each transverse process "
                "(foramen transversarium) for the vertebral artery.",
           "T": "Thoracic vertebrae carry facets for the heads and tubercles of the ribs.",
           "L": "Lumbar vertebrae have the largest bodies in the column and no rib facets or transverse foramina."}
    return "The %s %s vertebra (%s). %s" % (ORDW[n - 1], fam, lvl, gen[tag])


def _rdef(n):
    if n == 1:
        return ("The first rib is the shortest, broadest and most curved rib. The subclavian artery and vein "
                "cross its upper surface.")
    if n == 2:
        return ("The second rib joins the sternum at the sternal angle, the usual landmark for counting "
                "ribs from the front.")
    if n <= 7:
        return ("The %s rib, a true rib: its costal cartilage joins the sternum directly%s." %
                (ORDW[n - 1], " (it is the last true rib)" if n == 7 else ""))
    if n <= 10:
        return ("The %s rib, a false rib: its costal cartilage joins the cartilage of the rib above, "
                "not the sternum." % ORDW[n - 1])
    return ("The %s rib, a floating rib: its front end is free and ends in the muscles of the "
            "abdominal wall." % ORDW[n - 1])


def level_table():
    """Every level once: sid, canonical, name, parent, the TSD mesh stems, the BP3D concept name and
    the Z-Anatomy part names."""
    rows = []
    fam = {"C": ("cervical-vertebra", 7), "T": ("thoracic-vertebra", 12), "L": ("lumbar-vertebra", 5)}
    for tag in "CTL":
        parent, count = fam[tag]
        for n in range(1, count + 1):
            lvl = "%s%d" % (tag, n)
            name = lvl + " vertebra" + (" (atlas)" if lvl == "C1" else " (axis)" if lvl == "C2" else "")
            concept = ("atlas" if lvl == "C1" else "axis" if lvl == "C2" else
                       "%s %s vertebra" % (ORDW[n - 1], {"C": "cervical", "T": "thoracic", "L": "lumbar"}[tag]))
            za = ["Atlas (C1)"] if lvl == "C1" else ["Axis (C2)"] if lvl == "C2" else ["Vertebra " + lvl]
            rows.append({"sid": "vertebra-" + lvl.lower(), "name": name, "parent": parent,
                         "stems": ["vertebrae_" + lvl], "concept": concept, "sides": None, "za": za,
                         "definition": _vdef(tag, n), "region": "SPINE"})
    for n in range(1, 13):
        w = ORDW[n - 1]
        rows.append({"sid": "rib-%d" % n, "name": "%s rib" % _ordn(n), "parent": "rib",
                     "stems": ["rib_left_%d" % n, "rib_right_%d" % n], "concept": "%s rib" % w,
                     "sides": {"left": "left %s rib" % w, "right": "right %s rib" % w},
                     "za": ["%s rib (left)" % w.capitalize(), "%s rib (right)" % w.capitalize()],
                     "definition": _rdef(n), "region": "CHEST"})
    for r in rows:
        r["cid"] = r["sid"].replace("-", "_").upper()
    return rows


LEVELS = level_table()
LEVEL_REGION = {r["sid"]: r["region"] for r in LEVELS}      # ontology.py REGION
BY_SID = {r["sid"]: r for r in LEVELS}
PARENT_CLASS = {"cervical-vertebra": "vertebrae_C", "thoracic-vertebra": "vertebrae_T",
                "lumbar-vertebra": "vertebrae_L", "rib": "rib_"}


# ---------------------------------------------------------------- geometry
def _load_meshes(m):
    import numpy as np
    chunks, meshes = {}, {}
    for p in m["parts"]:
        if (p[10] if len(p) > 10 else 0) != MESH_SRC:
            continue
        stem = p[0][len("BODY_"):]
        if not (stem.startswith("vertebrae_") or stem.startswith("rib_")):
            continue
        ci = p[5]
        if ci not in chunks:
            c = m["chunks"][ci]
            raw = gzip.open(os.path.join(_REPO, c["url"].lstrip("/")), "rb").read()
            chunks[ci] = (np.frombuffer(raw, np.float32, c["v"] * 3, c["pos"]).reshape(-1, 3),
                          np.frombuffer(raw, np.uint32, c["i"], c["idx"]))
        P, I = chunks[ci]
        meshes[stem] = P[I[p[6]:p[6] + p[7]].reshape(-1, 3)].astype(np.float64)
    return meshes


def _inside(T, pt, d):
    import numpy as np
    v0, e1, e2 = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    h = np.cross(d, e2)
    a = (e1 * h).sum(1)
    ok = np.abs(a) > 1e-12
    f = np.where(ok, 1.0 / np.where(ok, a, 1.0), 0.0)
    s = pt - v0
    u = f * (s * h).sum(1)
    q = np.cross(s, e1)
    v = f * (q * d).sum(1)
    t = f * (e2 * q).sum(1)
    return int((ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-9)).sum()) % 2 == 1


def _level_of(meshes, pt, cls):
    """(stem, None) when the point sits unambiguously in one level of family `cls`, else (None, why)."""
    import numpy as np
    dirs = [np.array(x) / np.linalg.norm(x) for x in ([0.31, 0.72, 0.17], [-0.6, 0.2, 0.77], [0.1, -0.5, -0.86])]
    near = {}
    for stem, T in meshes.items():
        V = T.reshape(-1, 3)
        lo, hi = V.min(0), V.max(0)
        if np.any(pt < lo - 0.01) or np.any(pt > hi + 0.01):
            continue
        near[stem] = (sum(_inside(T, pt, d) for d in dirs) >= 2, float(np.sqrt(((V - pt) ** 2).sum(1)).min()))
    hits = [s for s, (i, _) in near.items() if i]
    if len(hits) != 1:
        return None, "inside %d level meshes" % len(hits)
    stem = hits[0]
    if not stem.startswith(cls):
        return None, "inside %s, not a %s mesh" % (stem, cls)
    close = [s for s, (_, dist) in near.items() if s != stem and dist * 1000 < MARGIN_MM]
    if close:
        return None, "%s is within %.0f mm" % (close[0], MARGIN_MM)
    return stem, None


def _sid_of_stem(stem):
    if stem.startswith("vertebrae_"):
        return "vertebra-" + stem.split("_")[1].lower()
    return "rib-" + stem.split("_")[2]


# ---------------------------------------------------------------- 2D pins
def plan_pins(m):
    import numpy as np
    meshes = _load_meshes(m)
    out, report = {}, []
    for mod in MODULES:
        a = json.load(open(os.path.join(_REPO, "atlas", mod, "atlas.json"), encoding="utf-8"))
        a = copy.deepcopy(a)
        for s in a["slices"]:
            q = np.array(s["q"], dtype=np.float64)
            for k, pin in enumerate(s["pins"]):
                base = BY_SID[pin["s"]]["parent"] if pin["s"] in BY_SID else pin["s"]
                if base not in PARENT_CLASS:
                    continue
                pt = q[:3] + pin["x"] / 100.0 * q[3:6] + pin["y"] / 100.0 * q[6:9]
                stem, why = _level_of(meshes, pt, PARENT_CLASS[base])
                pin["s"] = _sid_of_stem(stem) if stem else base
                if not stem:
                    report.append("%s slice %d pin %d (%s): kept generic, %s" % (mod, s["i"], k, base, why))
        used = {p["s"] for s in a["slices"] for p in s["pins"]}
        strs = {k: v for k, v in a["structures"].items() if k not in BY_SID}
        for r in LEVELS:                       # table order: C1..L5, then 1st..12th rib
            if r["sid"] in used:
                strs[r["sid"]] = {"name": r["name"], "category": a["structures"][r["parent"]]["category"],
                                  "definition": r["definition"], "parent": r["parent"]}
        a["structures"] = strs
        out[mod] = a
    return out, report


# ---------------------------------------------------------------- 3D manifest
def plan_manifest(m, shipped_sids):
    m = copy.deepcopy(m)
    concepts = {c[1].lower(): c for c in m["concepts"]}
    canon = m["canon"]
    for cid in [k for k, e in canon.items() if e.get("parent")]:       # idempotent: drop earlier level rows
        del canon[cid]
    stem_cid = {}
    for r in LEVELS:
        for st in r["stems"]:
            stem_cid[st] = r["cid"]
    za_cid = {}
    for r in LEVELS:
        for z in r["za"]:
            za_cid[z] = r["cid"]
    # parts: generic canonical back first (idempotent), then the level
    pcid = {r["cid"]: BY_SID[r["parent"]]["cid"] if r["parent"] in BY_SID else r["parent"].replace("-", "_").upper()
            for r in LEVELS}
    lvl_parts = {r["cid"]: {"parts": [], "live": [], "body": [], "atlas": [], "left": {}, "right": {}} for r in LEVELS}
    for i, p in enumerate(m["parts"]):
        src = p[10] if len(p) > 10 else 0
        cid = None
        if src in (1, 2):
            stem = p[0].split("_", 1)[1]
            cid = stem_cid.get(stem)
        elif src == 0:
            pass                                  # filled from the concept members below
        elif src == 3:
            cid = za_cid.get(p[1])
        if p[9] in pcid:                          # a level from an earlier run
            p[9] = pcid[p[9]]
        if cid is None:
            continue
        key = {1: "live", 2: "body", 3: "atlas"}[src]
        lvl_parts[cid][key].append(i)
        if p[11] in ("left", "right"):
            lvl_parts[cid][p[11]].setdefault(key, []).append(i)
        par = pcid[cid]
        if src == 3 and p[9] is None:
            # Z-Anatomy level bones had no canonical: the generic row collects them too
            pe = canon[par]
            if i not in pe.setdefault("atlas", []):
                pe["atlas"].append(i)
            if p[11] in ("left", "right"):
                ps = pe.setdefault(p[11], {"fma": None, "parts": [], "atlas_only": True})
                if i not in ps.setdefault("atlas", []):
                    ps["atlas"].append(i)
        p[9] = cid if (src != 3 or p[9] in (None, par)) else p[9]
    for r in LEVELS:
        if r["sid"] not in shipped_sids:
            continue
        c = concepts.get(r["concept"])
        if not c:
            sys.exit("BodyParts3D has no concept named %r" % r["concept"])
        e = {"kind": "concept", "fma": c[0],
             "note": "One level of %s; parts are the %s meshes of every body." % (
                 canon[pcid[r["cid"]]]["name"].lower(), r["concept"]),
             "name": r["name"], "region": r["region"], "definition": r["definition"],
             "parts": list(c[2]), "coverage": "full", "parent": pcid[r["cid"]]}
        for i in c[2]:
            m["parts"][i][9] = r["cid"]
        lp = lvl_parts[r["cid"]]
        if r["sides"]:
            for side, cname in r["sides"].items():
                sc = concepts.get(cname)
                if not sc:
                    sys.exit("BodyParts3D has no concept named %r" % cname)
                se = {"fma": sc[0], "parts": list(sc[2])}
                for key in ("live", "body", "atlas"):
                    if lp[side].get(key):
                        se[key] = lp[side][key]
                e[side] = se
        for key in ("live", "body", "atlas"):
            if lp[key]:
                e[key] = lp[key]
        canon[r["cid"]] = e
    for r in LEVELS:                               # a level that is not shipped keeps its generic name
        if r["sid"] not in shipped_sids:
            for p in m["parts"]:
                if p[9] == r["cid"]:
                    p[9] = pcid[r["cid"]]
    # curated Z-Anatomy links (wrong links fixed, more structures linked); after the levels, which it reads
    if _HERE not in sys.path:
        sys.path.insert(0, _HERE)
    import za_links
    za_links.apply(m)
    return m


def plan_index(m):
    ipath = os.path.join(OUT, "index.json")
    idx = json.load(open(ipath))
    idx = {k: v for k, v in idx.items() if k in m["canon"]}
    for k, e in m["canon"].items():
        idx[k] = e["kind"] if k not in idx or e.get("parent") else idx[k]
    return idx


def plan_map(shipped_sids, m):
    mp = json.load(open(os.path.join(_HERE, "bp3d-map.json"), encoding="utf-8"))
    rows = {k: v for k, v in mp["structures"].items() if not v.get("parent")}
    for r in LEVELS:
        if r["sid"] not in shipped_sids:
            continue
        e = m["canon"][r["cid"]]
        row = {"kind": "concept", "fma": e["fma"], "coverage": "full"}
        if r["sides"]:
            row["left"], row["right"] = e["left"]["fma"], e["right"]["fma"]
        row["parent"] = e["parent"]
        row["note"] = "Written by levels.py from the BodyParts3D concept '%s'." % r["concept"]
        rows[r["cid"]] = row
    mp["structures"] = dict(sorted(rows.items()))
    return mp


def dump_map(mp, text):
    """bp3d-map.json is hand-curated, one structure per line: only the structures block is rewritten,
    every other byte stays as it was."""
    lines = text.split("\n")
    a = lines.index('  "structures": {')
    b = next(i for i in range(a + 1, len(lines)) if lines[i] in ("  }", "  },"))
    items = list(mp["structures"].items())
    rows = []
    for i, (sk, v) in enumerate(items):
        body = "{ " + json.dumps(v, ensure_ascii=False, separators=(", ", ": "))[1:-1] + " }"
        rows.append("    %s: %s%s" % (json.dumps(sk), body, "," if i < len(items) - 1 else ""))
    out = "\n".join(lines[:a + 1] + rows + lines[b:])
    if json.loads(out) != mp:
        sys.exit("bp3d-map.json surgery did not round-trip")
    return out


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--check", action="store_true")
    g.add_argument("--write", action="store_true")
    a = ap.parse_args()
    sys.path.insert(0, _HERE)
    from bp3d_import import catalog_links, mark_plane_links

    mpath = os.path.join(OUT, "manifest.json")
    m = json.load(open(mpath, encoding="utf-8"))
    atl, report = plan_pins(m)
    shipped = set()
    for mod, ad in atl.items():
        shipped |= {s for s in ad["structures"] if s in BY_SID}
    m2 = plan_manifest(m, shipped)
    idx = plan_index(m2)
    mp = plan_map(shipped, m2)
    n_lvl = sum(1 for ad in atl.values() for s in ad["slices"] for p in s["pins"] if p["s"] in BY_SID)
    print("level pins %d, kept generic %d, level structures %d, level canon rows %d" % (
        n_lvl, len(report), len(shipped), sum(1 for e in m2["canon"].values() if e.get("parent"))))
    for line in report:
        print("  " + line)

    if a.check:
        bad = []
        for mod, ad in atl.items():
            cur = json.load(open(os.path.join(_REPO, "atlas", mod, "atlas.json"), encoding="utf-8"))
            if cur != ad:
                bad.append("atlas/%s/atlas.json" % mod)
        cur = json.load(open(mpath, encoding="utf-8"))
        want = dict(m2)
        if {k: v for k, v in cur.items() if k != "links"} != {k: v for k, v in want.items() if k != "links"}:
            bad.append("atlas/3d/manifest.json")
        if json.load(open(os.path.join(OUT, "index.json"))) != idx:
            bad.append("atlas/3d/index.json")
        if json.load(open(os.path.join(_HERE, "bp3d-map.json"), encoding="utf-8")) != mp:
            bad.append("atlas-pipeline/bp3d-map.json")
        if bad:
            print("levels.py --write would change: " + ", ".join(bad))
            return 1
        print("levels: shipped data matches")
        return 0

    for mod, ad in atl.items():
        with open(os.path.join(_REPO, "atlas", mod, "atlas.json"), "w", encoding="utf-8") as fh:
            json.dump(ad, fh, indent=1, ensure_ascii=False)      # living.py's format
    # links follow the new pins (catalog_links reads the atlas.json just written)
    m2["links"] = mark_plane_links(catalog_links(_REPO), m2["planes"])
    open(mpath, "w", encoding="utf-8").write(json.dumps(m2, separators=(",", ":"), ensure_ascii=False))
    open(os.path.join(OUT, "index.json"), "w").write(json.dumps(idx, separators=(",", ":")))
    mpath2 = os.path.join(_HERE, "bp3d-map.json")
    text = open(mpath2, encoding="utf-8").read()
    open(mpath2, "w", encoding="utf-8").write(dump_map(mp, text))
    print("wrote 3 modules, manifest.json, index.json, bp3d-map.json; now run ontology.py --write and atlas-index.mjs")
    return 0


if __name__ == "__main__":
    sys.exit(main())
