"""Export the Z-Anatomy body (CC BY-SA 4.0, LluisV/Z-Anatomy PC-Version Resources/Models/FBX) for the
RadioAnatome 3D layer, as the FOURTH source ("atlas", part flag 3).

Runs INSIDE Blender (it needs the FBX importer):
  blender -b --factory-startup --python za_export.py -- <fbx dir> <out dir>
Writes <out>/raw.json + <out>/parts.bin. za_merge.py fits the frame and writes live3d.json for
`pack3d.mjs live`. Each part carries `subs` (one sub-mesh per tissue material: muscle belly vs
tendon, bone vs cartilage), so the viewer colours tissues instead of whole systems. A part's
sub-meshes share its part index, so picking and selection still treat it as one structure.

Positions come out y-up, +z anterior (Blender is z-up facing -y). Scale/offset to the
BodyParts3D frame are FITTED by za_merge.py, not guessed here.
Skipped: label objects (.j/.i), muscle attachment patches (.o*/.e*, painted on the bones; a later
"show attachments" feature can use them), cross-section helpers, and the Regions/References files.
"""
import json
import os
import re
import struct
import sys

import bmesh
import bpy

FILES = [("SkeletalSystem100", "skeletal"), ("MuscularSystem100", "muscular"), ("VisceralSystem100", None),
         ("NervousSystem100", "nervous"), ("CardioVascular41", None), ("Joints100", "connective"),
         ("LymphoidOrgans100", "lymphatic")]
SKIP = re.compile(r"\.(j|i|o\d*[rl]?|e\d*[rl]?)(\.\d+)?$|^Cross Section", re.I)

# tissue class from the material name (Z-Anatomy names its materials by tissue; muscles by action)
TINTS = [(r"^(bone|suture)", "bone"), (r"^teeth", "tooth"), (r"^cartilage", "cartilage"), (r"^tendon", "tendon"),
         (r"^(fascia|peritoneum|bursa)", "fascia"), (r"^(ligament|articular capsule)", "ligament"),
         (r"^(nerve|nucleus)", "nerve"), (r"^white matter", "white"), (r"^(brain|cerebellum|.*lobe)", "grey"),
         (r"^(artery|pulmonary vein)", "artery"), (r"^(vein|pulmonary artery)", "vein"), (r"^lcr", "csf"),
         (r"^(lung|bronchi)", "lung"), (r"^gland", "gland"), (r"^mucosa", "mucosa"), (r"^intestine", "bowel"),
         (r"^ductus", "duct"), (r"^organ", "organ"), (r"^lymph", "lymph"), (r"^(eye|cornea)", "eye"),
         (r"^iris", "iris"), (r"^fat", "fat")]


def tint_of(mat, system):
    n = (mat or "").lower()
    for rx, t in TINTS:
        if re.match(rx, n):
            return t
    return "muscle" if system == "muscular" else None   # muscle materials are named by ACTION


def ancestors(o):
    out = []
    while o is not None:
        out.append(o.name.lower()); o = o.parent
    return " / ".join(out)


def system_of(default, o):
    if default:
        return default
    a = ancestors(o)
    if re.search(r"heart|cardiac|atri|ventric|valve|cusp", a):
        return "cardiac"
    if re.search(r"vein|venous|sinus|vena", a):
        return "venous"
    if re.search(r"arter|aorta|trunk|arch", a):
        return "arterial"
    if re.search(r"lung|bronch|trache|pleura|larynx|thoracic cavity", a):
        return "respiratory"
    if re.search(r"kidney|ureter|bladder|urethra|renal", a):
        return "urinary"
    if re.search(r"prostat|testi|ovar|uter|vagin|penis|scrot|semin|ductus deferens|epididym|vulva", a):
        return "reproductive"
    if re.search(r"thyroid|suprarenal|adrenal|pituitar|parathyroid", a):
        return "endocrine"
    return "digestive"


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    src, out = argv[0], argv[1]
    os.makedirs(out, exist_ok=True)
    parts, blob, seen = [], bytearray(), {}
    for fname, default in FILES:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=os.path.join(src, fname + ".fbx"))
        dg = bpy.context.evaluated_depsgraph_get()
        for o in bpy.context.scene.objects:
            if o.type != "MESH" or SKIP.search(o.name):
                continue
            system = system_of(default, o)
            bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
            bmesh.ops.triangulate(bm, faces=bm.faces[:])
            if not bm.faces:
                bm.free(); continue
            mats = [s.material.name if s.material else None for s in o.material_slots]
            by = {}
            for f in bm.faces:
                m = mats[f.material_index] if f.material_index < len(mats) else None
                by.setdefault(tint_of(m, system), []).append(f)
            subs = []
            for tint, faces in by.items():
                vmap, pos, idx = {}, [], []
                for f in faces:
                    for v in f.verts:
                        k = v.index
                        if k not in vmap:
                            vmap[k] = len(pos)
                            c = v.co
                            pos.append((c.x, c.z, -c.y))
                        idx.append(vmap[k])
                po = len(blob); blob += struct.pack("<%df" % (3 * len(pos)), *[x for p in pos for x in p])
                io = len(blob); blob += struct.pack("<%dI" % len(idx), *idx)
                subs.append({"tint": tint, "pos": po, "nv": len(pos), "idx": io, "ni": len(idx)})
            bm.free()
            name = o.name
            m = re.match(r"^(.*?)\.(l|r)(\.\d+)?$", name)
            stem, side = (m.group(1), "left" if m.group(2) == "l" else "right") if m else (re.sub(r"\.\d+$", "", name), None)
            pid = "ZA_" + re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_")
            if pid in seen:
                seen[pid] += 1; pid += "_%d" % seen[pid]
            else:
                seen[pid] = 0
            parts.append({"id": pid, "name": stem[:1].upper() + stem[1:] + (" (%s)" % side if side else ""), "stem": stem,
                          "side": side, "system": system, "file": fname, "group": o.parent.name if o.parent else None,
                          "subs": subs})
        print("ZA", fname, len(parts), "parts so far", len(blob) // 1_000_000, "MB", flush=True)
    open(os.path.join(out, "parts.bin"), "wb").write(blob)
    json.dump({"source": "Z-Anatomy (CC BY-SA 4.0)", "parts": parts}, open(os.path.join(out, "raw.json"), "w"))
    print("ZA done", len(parts))


main()
