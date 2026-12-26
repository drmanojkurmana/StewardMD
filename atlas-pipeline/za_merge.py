#!/usr/bin/env python3
"""Add the Z-Anatomy body (za_export.py -> pack3d.mjs live --prefix za- --json za.json) to
atlas/3d/manifest.json as the FOURTH 3D source ("atlas", part flag 3), the default body.

  python3 za_merge.py prep --work <za_export out dir>     # raw.json -> live3d.json (regions, canon, bounds)
  node pack3d.mjs live --in <work> --out atlas/3d --base <N> --prefix za- --json za.json --ratio 0.3 --error 0.003
  python3 za_merge.py merge --base <N> [--write]
  MESHOPT_DIR=<dir> node pack3d.mjs atlas-lod --out atlas/3d --error 0.006   # phone LOD of the atlas body
  python3 za_merge.py lod [--write]                       # atlas-lod.json -> manifest.atlas.lod

WHY it is safe to drop in: Z-Anatomy is built on BodyParts3D and keeps its frame (kidneys, mandible
and femurs coincide to the millimetre; checked in prep), so CT links and cut planes need no fit.
Like body_merge.py this strips any earlier atlas data first (idempotent), appends at the end, and
proves nothing outside the atlas body moved. Canon rows gain `atlas` (+ sided) part lists, matched
by NAME against the FMA concept names the canon already carries, never by similarity guesses.

AFTER THIS: run `python3 levels.py --write`. It re-applies the vertebra/rib levels and the curated
Z-Anatomy links (za_links.py), which a rebuild of the manifest or the living-CT modules drops.
"""
import argparse
import copy
import json
import os
import sys

import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(_HERE), "atlas", "3d")
SRC = 3
SOURCE_ROW = {"id": "atlas", "name": "Atlas body", "short": "Atlas",
              "desc": "Z-Anatomy whole-body atlas (built on BodyParts3D), coloured by tissue", "frame": "bp3d"}
# tissue colours: restrained, close to cadaver-atlas convention
TINTS = {"bone": "#e6dcc3", "tooth": "#f2ede0", "cartilage": "#b8cfd0", "muscle": "#a9483d", "tendon": "#ddd5c4",
         "fascia": "#d8cabd", "ligament": "#cfc6b0", "nerve": "#e5c65a", "white": "#ead9cc", "grey": "#d2a29a",
         "artery": "#c2392e", "vein": "#4566a8", "csf": "#8fc0da", "lung": "#d89f9c", "gland": "#c4876f",
         "mucosa": "#d38a84", "bowel": "#d6a088", "duct": "#9fbf6a", "organ": "#9e5443", "lymph": "#9dbb78",
         "eye": "#eeeae2", "iris": "#6b8ea3", "fat": "#e8d08a"}
CREDIT = ("Z-Anatomy (Lluis Vinent Juanico, Gauthier Kervyn), licensed under CC BY-SA 4.0, built on BodyParts3D, "
          "© The Database Center for Life Science, CC BY 4.0")


def load_manifest():
    return json.load(open(os.path.join(OUT, "manifest.json"), encoding="utf-8"))


def strip_atlas(m):
    m = copy.deepcopy(m)
    keep = [i for i, p in enumerate(m["parts"]) if (p[10] if len(p) > 10 else 0) != SRC]
    if keep != list(range(len(keep))):
        sys.exit("atlas parts are not at the end of the parts list")
    m["parts"] = [m["parts"][i] for i in keep]
    m["chunks"] = [c for c in m["chunks"] if c.get("src") != SRC]
    for e in m["canon"].values():
        e.pop("atlas", None)
        for side in ("left", "right"):
            if side in e:
                if e[side].get("atlas_only"):
                    del e[side]
                else:
                    e[side].pop("atlas", None)
    m["sources"] = [s for s in m["sources"] if s["id"] != "atlas"]
    m.pop("atlas", None)
    m.pop("tints", None)
    m["stats"].pop("atlas_parts", None)
    return m


def prep(work):
    raw = json.load(open(os.path.join(work, "raw.json")))
    blob = open(os.path.join(work, "parts.bin"), "rb").read()
    m = strip_atlas(load_manifest())
    # region of a Z-Anatomy part = region of the nearest BodyParts3D part (centroid to centroid)
    ref = [(p[8], p[4]) for p in m["parts"] if (p[10] if len(p) > 10 else 0) == 0 and p[8]]
    rc = np.array([[(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2] for b, _ in ref])
    rr = [r for _, r in ref]
    # name -> canon: the FMA concept names each canon row points at, plus the canon's own name
    cname = {c[0]: c[1].lower() for c in m["concepts"]}
    by_name = {}
    for cid, e in m["canon"].items():
        for key in (e.get("name"), cname.get(e.get("fma"))):
            if key:
                by_name.setdefault(key.lower(), cid)
        for side in ("left", "right"):
            f = (e.get(side) or {}).get("fma")
            if f and cname.get(f):
                by_name.setdefault(cname[f], cid)
    for p in raw["parts"]:
        pts = np.concatenate([np.frombuffer(blob, "<f4", s["nv"] * 3, s["pos"]).reshape(-1, 3) for s in p["subs"]])
        lo, hi = pts.min(0), pts.max(0)
        p["bounds"] = [round(float(x), 5) for x in list(lo) + list(hi)]
        c = (lo + hi) / 2
        p["region"] = m["regions"][rr[int(np.argmin(((rc - c) ** 2).sum(1)))]]
        stem = p["stem"].lower()
        names = [stem] + (["%s %s" % (p["side"], stem)] if p["side"] else []) + ([p["group"].lower()] if p.get("group") else [])
        p["canon"] = next((by_name[n] for n in names if n in by_name), None)
    # frame proof: the kidneys (meshes Z-Anatomy kept) sit where BodyParts3D has them. Remodelled
    # bones are not frame evidence (2026-12-09: femur head +-28 mm, mandible centre 11 mm anterior).
    za_by = {p["name"]: p["bounds"] for p in raw["parts"]}
    ref_by = {q[1]: q[8] for q in m["parts"] if (q[10] if len(q) > 10 else 0) == 0}
    pairs = {"Kidney (left)": "Left kidney", "Kidney (right)": "Right kidney"}
    for za, bp in pairs.items():
        a, b = za_by.get(za), ref_by.get(bp)
        if not (a and b):
            sys.exit("frame check: %s or %s missing" % (za, bp))
        d = max(abs((a[i] + a[i + 3]) / 2 - (b[i] + b[i + 3]) / 2) for i in range(3))
        print("frame %-16s vs %-12s centre offset %.1f mm" % (za, bp, d * 1000))
        if d > 0.01:
            sys.exit("Z-Anatomy frame no longer matches BodyParts3D")
    mapped = [p for p in raw["parts"] if p["canon"]]
    print("parts %d, mapped to canon %d (%d canon rows)" % (len(raw["parts"]), len(mapped), len({p["canon"] for p in mapped})))
    json.dump({"frame": "bp3d", "source": raw["source"], "planes": {}, "parts": raw["parts"]}, open(os.path.join(work, "live3d.json"), "w"))


def merge(base, write):
    path = os.path.join(OUT, "manifest.json")
    m = strip_atlas(load_manifest())
    before = copy.deepcopy(m)
    za = json.load(open(os.path.join(OUT, "za.json")))
    if len(m["parts"]) != base:
        sys.exit("manifest has %d non-atlas parts but the chunks were packed with --base %d" % (len(m["parts"]), base))
    sys_ix = {s["id"]: i for i, s in enumerate(m["systems"])}
    chunk_base = len(m["chunks"])
    for c in za["chunks"]:
        m["chunks"].append(dict(c, src=SRC))
    for j, p in enumerate(za["parts"]):
        gi = base + j
        cid = p.get("canon")
        e = m["canon"].get(cid) if cid else None
        reg = m["regions"].index(p["region"]) if p["region"] in m["regions"] else m["regions"].index("BODY")
        fma = (e.get("fma") or "") if e else ""
        m["parts"].append([p["id"], p["name"], fma, sys_ix[p["system"]], reg, chunk_base + p["chunk"],
                           p["iStart"], p["iCount"], p["bounds"], cid, SRC, p.get("side")])
        if e is not None:
            e.setdefault("atlas", []).append(gi)
            if p.get("side"):
                e.setdefault(p["side"], {"fma": None, "parts": [], "atlas_only": True}).setdefault("atlas", []).append(gi)
    m["sources"].insert(0, SOURCE_ROW)
    m["tints"] = TINTS
    # membranes and fasciae (pleura, omenta, fascia lata, brachial fascia, bursae...) wrap the organs and
    # muscles like a coat, so they start hidden in the viewer (Layers > Membranes; selection still shows them)
    # The cornea, aqueous, lens and vitreous are clear in life; drawn solid they make a white ball with a cataract.
    clear = tuple("ZA_%s_" % x for x in ("Cornea", "Anterior_chamber_of_eyeball", "Anterior_segment_of_eyeball", "Lens", "Zonular_fibres", "Vitreous_body"))
    hide = [p["id"] for p in za["parts"] if p.get("tints") == ["fascia"] or p["id"].startswith(clear)]
    m["atlas"] = {"source": za["source"], "stats": za["stats"], "credit": CREDIT, "hide": hide}
    lod = plan_lod(m)
    if lod:
        m["atlas"]["lod"] = lod
    m["stats"]["atlas_parts"] = len(za["parts"])
    chk = strip_atlas(m)
    for k in before:
        if chk[k] != before[k]:
            sys.exit("merge changed %r outside the atlas body" % k)
    print("parts %d (+%d atlas)  chunks %d (+%d)  triangles %d  gz %.1f MB" % (
        len(m["parts"]), len(za["parts"]), len(m["chunks"]), len(za["chunks"]), za["stats"]["triangles"], za["stats"]["gz"] / 1e6))
    if write:
        open(path, "w", encoding="utf-8").write(json.dumps(m, separators=(",", ":"), ensure_ascii=False))
        print("wrote", path)
    else:
        print("checked; nothing written (pass --write)")


def plan_lod(m):
    """manifest.atlas.lod from atlas-lod.json, or None when it is missing or stale (an LOD chunk
    whose full chunk is gone or changed size would show the wrong body; the viewer then keeps full)."""
    path = os.path.join(OUT, "atlas-lod.json")
    if not os.path.exists(path):
        return None
    lod = json.load(open(path))
    full = {c["id"] for c in m["chunks"] if c.get("src") == SRC}
    if {c["of"] for c in lod["chunks"]} != full or len(lod["chunks"]) != len(full):
        print("atlas-lod.json does not match the atlas chunks; rebuild it (pack3d.mjs atlas-lod)")
        return None
    return {"ratio": lod["ratio"], "error": lod["error"], "chunks": lod["chunks"], "stats": lod["stats"]}


def merge_lod(write):
    path = os.path.join(OUT, "manifest.json")
    m = load_manifest()
    if "atlas" not in m:
        sys.exit("no atlas body in the manifest")
    lod = plan_lod(m)
    if not lod:
        sys.exit("no usable atlas-lod.json")
    m["atlas"]["lod"] = lod
    print("atlas LOD: %d chunks, %d -> %d triangles, %.1f -> %.1f MB gz" % (
        len(lod["chunks"]), lod["stats"]["sourceTriangles"], lod["stats"]["triangles"],
        lod["stats"]["sourceGz"] / 1e6, lod["stats"]["gz"] / 1e6))
    if write:
        open(path, "w", encoding="utf-8").write(json.dumps(m, separators=(",", ":"), ensure_ascii=False))
        print("wrote", path)
    else:
        print("checked; nothing written (pass --write)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["prep", "merge", "lod"])
    ap.add_argument("--work")
    ap.add_argument("--base", type=int)
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    if a.cmd == "prep":
        prep(a.work)
    elif a.cmd == "lod":
        merge_lod(a.write)
    else:
        merge(a.base, a.write)
