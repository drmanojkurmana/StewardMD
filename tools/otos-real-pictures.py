#!/usr/bin/env python3
"""Builds otos/real.json and otos/real/*.webp from checked crops of open-access figures.
  python3 tools/otos-real-pictures.py <work folder>      the folder holds pick/*.jpg, pick/<part>.json, extra.json (more crops: paper and fig, or credit, licence and url), xml/<PMC>.xml and accept.json
accept.json = {"ear-<condition>-<n>": {"cases": [...], "caption": {en, hi}, "alt": {en, hi}, "side": "R"|"L"|null, "wait": true?}}: only pictures named there are used.
A paper passes only with a CC BY or CC0 licence in its own text; NC, ND, SA and unknown licences stop the build."""
import json, os, re, sys
import xml.etree.ElementTree as ET
from PIL import Image
W = sys.argv[1]; ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, "otos", "real"); H = "{http://www.w3.org/1999/xlink}href"
txt = lambda e: re.sub(r"\s+", " ", "".join(e.itertext())).strip() if e is not None else ""

def paper(pmc):
    r = ET.parse(os.path.join(W, "xml", pmc + ".xml")).getroot(); m = r.find(".//article-meta")
    lic = " ".join(" ".join(filter(None, [e.get(H)] + [x.get(H) for x in e.iter()])) + " " + txt(e) for e in m.iter("license")).lower()
    v = re.search(r"creativecommons\.org/licenses/by/(\d\.\d)", lic); zero = "publicdomain/zero" in lic
    if re.search(r"by-(nc|nd|sa)|non-?commercial|noderiv|no-?derivatives", lic) or not (v or zero): raise SystemExit(pmc + ": licence not CC BY or CC0: " + lic[:200])
    names = [txt(n.find("surname")) for n in m.findall('.//contrib[@contrib-type="author"]/name')]
    year = min([int(txt(y)) for y in m.findall("pub-date/year")] or [0]); who = names[0] + (" et al." if len(names) > 2 else " and " + names[1] if len(names) == 2 else "") if names else txt(m.find(".//collab"))
    return "%s, %s %s" % (who, txt(r.find(".//journal-title")), year), "CC0 1.0" if zero and not v else "CC BY " + v.group(1), "https://pmc.ncbi.nlm.nih.gov/articles/%s/" % pmc

def main():
    acc = json.load(open(os.path.join(W, "accept.json"))); info = {}
    for part in ("ear", "nose", "larynx", "vertigo"):
        f = os.path.join(W, "pick", part + ".json")
        if os.path.exists(f): info.update({part + "-" + k: v for k, v in json.load(open(f)).items()})
    info.update(json.load(open(os.path.join(W, "extra.json"))))
    os.makedirs(OUT, exist_ok=True); items = []; keep = set()
    for i, k in enumerate(acc):
        a = acc[k]; x = info[k]; part = k.split("-")[0]; credit, lic, url = (x["credit"], x["licence"], x["url"]) if "credit" in x else paper(x["paper"]); assert re.fullmatch(r"CC BY \d\.\d|CC0 1\.0", lic), (k, lic); im = Image.open(os.path.join(W, "pick", k + ".jpg")).convert("RGB"); im.thumbnail((1000, 1000), Image.LANCZOS)
        name = "p%03d.webp" % (i + 1); im.save(os.path.join(OUT, name), quality=84, method=6); keep.add(name) # neutral names: the address is in the page before the answer
        it = {"lab": {"ear": "ear", "vertigo": "vertigo"}.get(part, "scope"), "cases": a["cases"], "tab": "look", "src": "real/" + name, "w": im.width, "h": im.height, "kind": a.get("kind", "photo"), "reveals": bool(a.get("wait")), "caption": a["caption"], "alt": a["alt"],
              "credit": credit + (", " + x["fig"].rstrip(".") + " (cropped)" if "fig" in x else " (made smaller)"), "licence": lic, "url": url}
        if a.get("side"): it["side"] = a["side"]
        items.append(it)
    extra = sorted(set(os.listdir(OUT)) - keep)
    if extra: raise SystemExit("not in the list, remove by hand: " + ", ".join(extra))
    json.dump({"v": 1, "items": items}, open(os.path.join(ROOT, "otos", "real.json"), "w"), ensure_ascii=False, indent=1); print(len(items), "pictures", sum(os.path.getsize(os.path.join(OUT, n)) for n in keep) // 1024, "KB")

main()
