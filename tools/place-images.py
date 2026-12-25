#!/usr/bin/env python3
"""Image placement, step 2 of 2 (owner 2026-12-03: "understand content and concept and place them"). Dev-only.

Reads the rendered text blocks of every screen (prep/build/imgplace-blocks.jsonl, from tools/extract-image-blocks.mjs)
and every picture in the bank (kb/dist/imglib/<system>.json), and decides by meaning which pictures belong after which
block. No AI service, no cost: two local models.

  1. Retrieval: BAAI/bge-base-en-v1.5 embeds each picture's own words (title, caption, alt text, the record it came
     from; credit and licence lines removed) and each block (screen title + block text). Per screen, the 40 best
     block/picture pairs by cosine go forward, each picture once per screen.
  2. Judgement: BAAI/bge-reranker-v2-m3, a cross-encoder that reads the block and the picture text together, scores
     each pair. Pairs at or above --min (calibrated on a hand-checked sample, see --sample) are kept: at most 3
     pictures after one block and 12 per screen, best first. One picture may be placed on any number of screens.

RUN    venv with torch + sentence-transformers (see tools/prep-embed.py), then
       python tools/place-images.py [--min 0.5] [--sample 200]
OUT    kb/dist/imglib/place/index.json  {"v", "sys": [system slugs], "n": {module: shard count}, "min", "models"}
       kb/dist/imglib/place/<module>-<shard>.json  {screen id: {block key: [[system index, item index], ...]}}
       shard = FNV-1a(screen id) % n[module], the same rule as SMD_IMGLIB (image-library.js blockKey)
       "at" in index.json is [count, hash] of each system's pictures. If the library is rebuilt and a list shifts,
       test/image-library.test.mjs fails: run  python tools/place-images.py --remap <git ref of the last good library>
       --write-only --verdicts FILE --min 0.5 keeps only pairs a vision model approved after looking at the picture
       (2026-12-18: Qwen4-35B-A3B on Kaggle; it caught captions that do not match their picture).
       --sample N writes prep/build/imgplace-sample.tsv (N pairs across score bands) to hand-check precision.
"""
import hashlib
import json
import os
import random
import re
import subprocess
import sys

try:
    import numpy as np
except ImportError:   # --remap needs only the standard library
    np = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(ROOT, "kb", "dist", "imglib")
BUILD = os.path.join(ROOT, "prep", "build")
OUT = os.path.join(LIB, "place")
EMB = os.environ.get("PLACE_EMBED_MODEL", "BAAI/bge-base-en-v1.5")
RR = os.environ.get("PLACE_RERANK_MODEL", "BAAI/bge-reranker-v2-m3")
QUERY = "Represent this sentence for searching relevant passages: "
SHARDS = {"kb": 64, "cx": 8, "sgx": 4, "les": 32}
PER_BLOCK, PER_SCREEN, CANDIDATES = 3, 12, 40


def arg(k, d=None):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d


# Credit, licence and provenance wording is shared by thousands of pictures and says nothing about what they show.
CREDIT = re.compile(r"[^.]*(illustration:|image:|credit|cc by|cc0|creative commons|wikimedia|public domain|licen[cs]e|"
                    r"stewardmd original|courtesy|source:|photo:|\bvia\b)[^.]*\.?", re.I)


def clean(s):
    s = CREDIT.sub(" ", str(s or ""))
    return re.sub(r"\s+", " ", s).strip(" .")


def image_text(e):
    parts = [clean(e.get("t")), clean(e.get("c")), clean(e.get("a"))]
    rn = clean(e.get("rn") or e.get("kn") or "")
    if rn and rn.lower() not in parts[0].lower():
        parts.append("Topic: " + rn)
    if e.get("k"):
        parts.append("(" + str(e["k"]) + ")")
    seen, out = set(), []
    for p in parts:   # captions often repeat the title or alt text word for word
        if p and p.lower() not in seen:
            seen.add(p.lower())
            out.append(p)
    return ". ".join(out)[:600]


def fnv(s):
    s = re.sub(r"[^a-z0-9]+", " ", str(s).lower()).strip()
    h = 0x811C9DC5
    for ch in s:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def read_lib(rel, ref=None):
    if ref:
        return json.loads(subprocess.check_output(["git", "show", ref + ":kb/dist/imglib/" + rel], cwd=ROOT))
    return json.load(open(os.path.join(LIB, rel)))


def system_items(s, ref=None):
    """One system's pictures in the order the phone holds them (image-library.js loadSystem): base file, then redrawn parts."""
    out = list(read_lib(s["slug"] + ".json", ref)["items"])
    if s.get("redrawCount"):
        for p in range(1, (s.get("redrawParts") or 1) + 1):
            out += read_lib(s["slug"] + "-redraw" + ("" if p == 1 else "-%d" % p) + ".json", ref)["items"]
    return out


def file_of(src):
    return str(src or "").split("?")[0].split("/")[-1]


def family(fid):
    """The drawing and the photo of one textbook figure (x, x-g, x-v2) are one picture to a reader."""
    return re.sub(r"-(?:v2|g)$", "", fid)


def load_images():
    ix = read_lib("index.json")
    figs = json.load(open(os.path.join(ROOT, "kb", "imglib", "redraw-figures.json")))["items"]
    fig = {f["src"]: f for f in figs}
    sys_list, items = [], []
    for si, s in enumerate(ix["systems"]):
        sys_list.append(s["slug"])
        for ii, e in enumerate(system_items(s)):
            f, r = file_of(e.get("s")), fig.get(e.get("s"))
            items.append({"ref": [si, ii], "file": f, "ka": e.get("ka"), "text": image_text(e), "title": e.get("t", ""),
                          "fam": family(r["id"]) if r else f, "skip": bool(r and r.get("libraryOnly"))})
    return sys_list, items


def stamp(ref=None):
    """Per system: how many pictures there were and a hash of their file names, so a shifted list fails the tests."""
    out = []
    for s in read_lib("index.json", ref)["systems"]:
        files = [file_of(e.get("s")) for e in system_items(s, ref)]
        out.append([len(files), hashlib.sha1("\n".join(files).encode()).hexdigest()[:12]])
    return out


def remap(ref):
    """The library changed after the placement run: point every placement at the same picture's new position."""
    old_sys = [s["slug"] for s in read_lib("index.json", ref)["systems"]]
    new_ix = read_lib("index.json")["systems"]
    old = [[e.get("s") for e in system_items(s, ref)] for s in read_lib("index.json", ref)["systems"]]
    at = {}
    for si, s in enumerate(new_ix):
        for ii, e in enumerate(system_items(s)):
            at.setdefault(e.get("s"), []).append([si, ii])
    lost = 0
    for f in sorted(os.listdir(OUT)):
        if f == "index.json":
            continue
        d = json.load(open(os.path.join(OUT, f)))
        for screen in d.values():
            for k, refs in screen.items():
                new = []
                for si, ii in refs:
                    hit = at.get(old[si][ii]) or []
                    same = [h for h in hit if new_ix[h[0]]["slug"] == old_sys[si]]
                    if hit:
                        new.append((same or hit)[0])
                    else:
                        lost += 1
                screen[k] = new
        json.dump(d, open(os.path.join(OUT, f), "w"), separators=(",", ":"))
    ix = json.load(open(os.path.join(OUT, "index.json")))
    ix["sys"], ix["at"] = [s["slug"] for s in new_ix], stamp()
    json.dump(ix, open(os.path.join(OUT, "index.json"), "w"))
    print("remapped; pictures no longer in the library:", lost)


def load_screens(items):
    screens = []
    links = json.load(open(os.path.join(ROOT, "kb", "imglib", "redraw-figures-links.json")))
    bucket = {"kb": links["kb"], "les": links["lessons"]}   # redrawn figures these screens already show on their own
    fam = {}
    for x in items:
        fam.setdefault(x["fam"], set()).add(x["file"])
    for line in open(os.path.join(BUILD, "imgplace-blocks.jsonl")):
        r = json.loads(line)
        seen, b = set(), []
        for k, t in r["b"]:
            if k not in seen and len(t) >= 30:
                seen.add(k)
                b.append((k, t[:700]))
        if b:
            own = set(r.get("own") or [])
            for fid in bucket.get(r["m"], {}).get(r["s"], []):
                own |= fam.get(family(fid), set())
            screens.append({"m": r["m"], "s": r["s"], "title": r.get("title") or r["s"], "own": own, "b": b})
    return screens


def embed(model, texts, cache, prefix=""):
    if os.path.exists(cache) and not "--fresh" in sys.argv:
        v = np.load(cache)
        if v.shape[0] == len(texts):
            return v
    v = model.encode([prefix + t for t in texts], batch_size=128, normalize_embeddings=True, show_progress_bar=True,
                     convert_to_numpy=True).astype(np.float32)
    np.save(cache, v)
    return v


def main():
    if "--remap" in sys.argv:
        return remap(arg("--remap"))
    sys_list, items = load_images()
    screens = load_screens(items)
    if "--write-only" in sys.argv:   # re-threshold the saved scores without running the models again
        scored = [tuple(x) for x in json.load(open(os.path.join(BUILD, "imgplace-scored.json")))]
        return write(screens, items, sys_list, scored, float(arg("--min", 0.5)))
    import torch
    from sentence_transformers import CrossEncoder, SentenceTransformer
    dev = "mps" if torch.backends.mps.is_available() else "cpu"
    print("images", len(items), "screens", len(screens), "blocks", sum(len(s["b"]) for s in screens), flush=True)

    emb = SentenceTransformer(EMB, device=dev)
    iv = embed(emb, [x["text"] for x in items], os.path.join(BUILD, "imgplace-img.npy"))
    flat = [(si, bi) for si, s in enumerate(screens) for bi in range(len(s["b"]))]
    bv = embed(emb, [screens[si]["title"] + ": " + screens[si]["b"][bi][1] for si, bi in flat],
               os.path.join(BUILD, "imgplace-blk.npy"), QUERY)
    del emb

    # retrieval: per screen, the best block/picture pairs, each picture once, own pictures left out
    I = torch.from_numpy(iv).to(dev)
    by_file = {}
    for j, x in enumerate(items):   # the same file can sit in two systems; keep its first entry
        by_file.setdefault(x["file"], j)
    keep = torch.zeros(len(items), dtype=torch.bool)
    for j in by_file.values():
        keep[j] = not items[j]["skip"]
    keep = keep.to(dev)
    files, by_ka = {}, {}
    for j, x in enumerate(items):
        files.setdefault(x["file"], []).append(j)
        if x["ka"]:
            by_ka.setdefault(x["ka"], []).append(j)
    cand, row = [], 0
    for si, s in enumerate(screens):
        n = len(s["b"])
        B = torch.from_numpy(bv[row:row + n]).to(dev)
        row += n
        sim = B @ I.T
        sim[:, ~keep] = -1
        bad = [j for f in s["own"] for j in files.get(f, [])] + (by_ka.get(s["s"], []) if s["m"] == "kb" else [])
        if bad:
            sim[:, bad] = -1
        k = min(8, sim.shape[1])
        top_v, top_i = sim.topk(k, dim=1)
        pairs = sorted(((float(top_v[b, r]), b, int(top_i[b, r])) for b in range(n) for r in range(k)), reverse=True)
        used = set()
        for c, b, j in pairs:
            if j in used:
                continue
            used.add(j)
            cand.append((si, b, j, c))
            if len(used) >= CANDIDATES:
                break
    print("candidates", len(cand), flush=True)

    json.dump(cand, open(os.path.join(BUILD, "imgplace-cand.json"), "w"))
    # judgement
    rr = CrossEncoder(RR, device=dev, max_length=384, model_kwargs={"dtype": torch.float16} if dev == "mps" else {})
    q = [screens[si]["title"] + ": " + screens[si]["b"][b][1] for si, b, j, c in cand]
    p = [items[j]["text"] for si, b, j, c in cand]
    scores = rr.predict(list(zip(q, p)), batch_size=32, show_progress_bar=True, activation_fn=torch.nn.Sigmoid())
    scored = [(float(sc), si, b, j, c) for sc, (si, b, j, c) in zip(scores, cand)]
    json.dump([[round(x[0], 4), x[1], x[2], x[3], round(x[4], 4)] for x in scored], open(os.path.join(BUILD, "imgplace-scored.json"), "w"))

    n_sample = int(arg("--sample", 0))
    if n_sample:
        random.seed(7)
        bands = [(0.0, 0.2), (0.2, 0.4), (0.4, 0.6), (0.6, 0.8), (0.8, 1.01)]
        with open(os.path.join(BUILD, "imgplace-sample.tsv"), "w") as f:
            f.write("score\tmodule\tscreen\tblock\tpicture\n")
            for lo, hi in bands:
                pool = [x for x in scored if lo <= x[0] < hi]
                for sc, si, b, j, c in random.sample(pool, min(len(pool), n_sample // len(bands))):
                    s = screens[si]
                    f.write("%.3f\t%s\t%s\t%s\t%s\n" % (sc, s["m"], s["title"], s["b"][b][1][:300].replace("\t", " "), items[j]["text"][:300].replace("\t", " ")))
        print("sample written", flush=True)

    write(screens, items, sys_list, scored, float(arg("--min", 0.5)))


def write(screens, items, sys_list, scored, mn):
    per = {}
    vf = arg("--verdicts")   # step 3: {"module|screen|block key|file": chance the picture itself fits, 0 to 1}
    if vf:
        seen = json.load(open(vf))
        fit = lambda si, b, j: seen.get("|".join((screens[si]["m"], screens[si]["s"], screens[si]["b"][b][0], items[j]["file"])), 0)
        # a picture nobody looked at scores 0 and is left out; the better-looking fit goes first
        scored = [(fit(si, b, j), si, b, j, c) for sc, si, b, j, c in scored]
    iv = np.load(os.path.join(BUILD, "imgplace-img.npy"))
    for sc, si, b, j, c in sorted(scored, reverse=True):
        if sc < mn:
            break
        s = screens[si]
        d = per.setdefault(si, {"n": 0, "b": {}, "j": []})
        k = s["b"][b][0]
        if d["n"] >= PER_SCREEN or len(d["b"].get(k, [])) >= PER_BLOCK:
            continue
        # one version of a figure per screen, and no two pictures whose words say the same thing
        if any(items[o]["fam"] == items[j]["fam"] or float(iv[o] @ iv[j]) > 0.95 for o in d["j"]):
            continue
        d["b"].setdefault(k, []).append(items[j]["ref"])
        d["j"].append(j)
        d["n"] += 1
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        os.remove(os.path.join(OUT, f))
    shards = {}
    per = {si: d for si, d in per.items() if d["n"]}
    for si, d in per.items():
        s = screens[si]
        shards.setdefault((s["m"], fnv(s["s"]) % SHARDS[s["m"]]), {})[s["s"]] = d["b"]
    for (m, n), body in shards.items():
        json.dump(body, open(os.path.join(OUT, "%s-%d.json" % (m, n)), "w"), separators=(",", ":"))
    json.dump({"v": 1, "sys": sys_list, "n": SHARDS, "min": mn, "models": [EMB, RR], "at": stamp()}, open(os.path.join(OUT, "index.json"), "w"))
    cov = {}
    for si in per:
        cov[screens[si]["m"]] = cov.get(screens[si]["m"], 0) + 1
    tot = {}
    for s in screens:
        tot[s["m"]] = tot.get(s["m"], 0) + 1
    print("placed", sum(d["n"] for d in per.values()), "pictures; screens with pictures", {m: "%d/%d" % (cov.get(m, 0), tot[m]) for m in tot})


if __name__ == "__main__":
    main()
