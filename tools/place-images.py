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
       --sample N writes prep/build/imgplace-sample.tsv (N pairs across score bands) to hand-check precision.
"""
import json
import os
import random
import re
import sys

import numpy as np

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


def load_images():
    ix = json.load(open(os.path.join(LIB, "index.json")))
    sys_list, items = [], []
    for si, s in enumerate(ix["systems"]):
        sys_list.append(s["slug"])
        for ii, e in enumerate(json.load(open(os.path.join(LIB, s["slug"] + ".json")))["items"]):
            f = str(e.get("s", "")).split("?")[0].split("/")[-1]
            items.append({"ref": [si, ii], "file": f, "ka": e.get("ka"), "text": image_text(e), "title": e.get("t", "")})
    return sys_list, items


def load_screens():
    screens = []
    for line in open(os.path.join(BUILD, "imgplace-blocks.jsonl")):
        r = json.loads(line)
        seen, b = set(), []
        for k, t in r["b"]:
            if k not in seen and len(t) >= 30:
                seen.add(k)
                b.append((k, t[:700]))
        if b:
            screens.append({"m": r["m"], "s": r["s"], "title": r.get("title") or r["s"], "own": set(r.get("own") or []), "b": b})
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
    sys_list, items = load_images()
    screens = load_screens()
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
        keep[j] = True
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

    # judgement
    rr = CrossEncoder(RR, device=dev, max_length=384)
    q = [screens[si]["title"] + ": " + screens[si]["b"][b][1] for si, b, j, c in cand]
    p = [items[j]["text"] for si, b, j, c in cand]
    scores = rr.predict(list(zip(q, p)), batch_size=64, show_progress_bar=True, activation_fn=torch.nn.Sigmoid())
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
    for sc, si, b, j, c in sorted(scored, reverse=True):
        if sc < mn:
            break
        s = screens[si]
        d = per.setdefault(si, {"n": 0, "b": {}})
        k = s["b"][b][0]
        if d["n"] >= PER_SCREEN or len(d["b"].get(k, [])) >= PER_BLOCK:
            continue
        d["b"].setdefault(k, []).append(items[j]["ref"])
        d["n"] += 1
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        os.remove(os.path.join(OUT, f))
    shards = {}
    for si, d in per.items():
        s = screens[si]
        shards.setdefault((s["m"], fnv(s["s"]) % SHARDS[s["m"]]), {})[s["s"]] = d["b"]
    for (m, n), body in shards.items():
        json.dump(body, open(os.path.join(OUT, "%s-%d.json" % (m, n)), "w"), separators=(",", ":"))
    json.dump({"v": 1, "sys": sys_list, "n": SHARDS, "min": mn, "models": [EMB, RR]}, open(os.path.join(OUT, "index.json"), "w"))
    cov = {}
    for si in per:
        cov[screens[si]["m"]] = cov.get(screens[si]["m"], 0) + 1
    tot = {}
    for s in screens:
        tot[s["m"]] = tot.get(s["m"], 0) + 1
    print("placed", sum(d["n"] for d in per.values()), "pictures; screens with pictures", {m: "%d/%d" % (cov.get(m, 0), tot[m]) for m in tot})


if __name__ == "__main__":
    main()
