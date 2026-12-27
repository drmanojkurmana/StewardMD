"""Curated links from Z-Anatomy (atlas body, src 3) meshes to canonical 3D structures.

WHY: za_merge.py maps Z-Anatomy meshes to canon rows by name and group at prep time. That gave some
wrong links (the superior mesenteric, renal and lumbar arteries showed as "Aorta"; the azygos and
brachiocephalic veins as "Superior vena cava") and left about 30 canon rows with nothing to show in
the atlas body. This table fixes both, by exact Z-Anatomy mesh name, so a tap names what was tapped.

RULES (medical accuracy):
  * Only exact Z-Anatomy mesh names; a name that is missing stops the run.
  * A mesh joins a structure only when it IS that structure or a named part of it. A branch is not
    its parent vessel: branches with no canon row of their own are unlinked (UNLINK) and keep their
    own Z-Anatomy name when tapped.
  * Composites (COMPOSITE) only gather meshes for highlighting; each mesh keeps its own link.

Called from levels.py plan_manifest, after the vertebra and rib levels, so `levels.py --check` covers it.
"""

# canon id -> Z-Anatomy mesh names. A (name, side) pair sets the side where the mesh name has none.
LINKS = {
    "AORTA": ["Ascending aorta", "Aortic arch", "Thoracic aorta", "Abdominal aorta"],
    "SUPERIOR_VENA_CAVA": ["Superior vena cava"],
    "BRACHIOCEPHALIC_VEIN": [("Left brachiocephalic vein", "left"), ("Right brachiocephalic vein", "right")],
    "INFERIOR_VENA_CAVA": ["Inferior vena cava (abdominal part)", "Inferior vena cava (thoracic part)"],
    "PORTAL_VEIN": ["Hepatic portal vein"],
    "COMMON_CAROTID_ARTERY": [("Left common carotid artery", "left"), ("Right common carotid artery", "right")],
    "SUBCLAVIAN_ARTERY": [("Left subclavian artery", "left"), ("Right subclavian artery", "right")],
    "PULMONARY_VEIN": [("Left superior pulmonary vein", "left"), ("Left inferior pulmonary vein", "left"),
                       ("Right superior pulmonary vein", "right"), ("Right inferior pulmonary vein", "right")],
    "ILIAC_ARTERY": ["%s iliac artery (%s)" % (k, s) for k in ("Common", "External", "Internal")
                     for s in ("left", "right")],
    "ILIAC_VEIN": ["%s iliac vein (%s)" % (k, s) for k in ("Common", "External", "Internal")
                   for s in ("left", "right")],
    "HEART": ["Right atrium", "Left atrium", "Right ventricle", "Left ventricle"],
    "ADRENAL_GLAND": ["Suprarenal gland (left)", "Suprarenal gland (right)"],
    "SPINAL_CORD": ["Anterior horn of spinal cord", "Posterior horn of spinal cord", "White matter of spinal cord"],
    "COLON": ["Ascending colon", "Transverse colon", "Descending colon", "Sigmoid colon"],
    "SMALL_BOWEL": ["Jejunum"],
    "STERNUM": ["Manubrium of sternum", "Body of sternum", "Xiphoid process"],
    "UPPER_LOBE_LEFT": [("Superior lobe of left lung", "left")],
    "LOWER_LOBE_LEFT": [("Inferior lobe of left lung", "left")],
    "UPPER_LOBE_RIGHT": [("Superior lobe of right lung", "right")],
    "LOWER_LOBE_RIGHT": [("Inferior lobe of right lung", "right")],
    "MIDDLE_LOBE_RIGHT": [("Middle lobe of right lung", "right")],
    "ILIOPSOAS": ["Psoas major (left)", "Psoas major (right)", "Iliacus muscle (left)", "Iliacus muscle (right)"],
    "GLUTEAL_MUSCLE": ["Gluteus %s muscle (%s)" % (k, s) for k in ("maximus", "medius", "minimus")
                       for s in ("left", "right")],
    # TotalSegmentator 'autochthon' = erector spinae + semispinalis (the canon row's own note).
    # "Iliocostalis colli muscle" has no side in its name, so none is claimed for it.
    "AUTOCHTHONOUS_BACK_MUSCLE": ["Iliocostalis colli muscle", "Iliocostalis colli muscle (right)"] + [
        "%s muscle (%s)" % (k, s) for k in (
            "Iliocostalis lumborum", "Iliocostalis thoracis", "Longissimus thoracis", "Longissimus colli",
            "Longissimus capitis", "Spinalis thoracis", "Spinalis colli", "Spinalis capitis",
            "Semispinalis thoracis", "Semispinalis colli") for s in ("left", "right")],
    "TARSAL": ["%s (%s)" % (k, s) for k in ("Talus", "Calcaneus", "Navicular bone", "Cuboid bone",
                                            "Medial cuneiform bone", "Intermediate cuneiform bone",
                                            "Lateral cuneiform bone") for s in ("left", "right")],
    "METATARSAL": ["%s metatarsal bone (%s)" % (k, s) for k in ("First", "Second", "Third", "Fourth", "Fifth")
                   for s in ("left", "right")],
    "PHALANX_FOOT": ["%s phalanx of %s finger of foot (%s)" % (p, d, s)
                     for p, d in [("Proximal", "first"), ("Distal", "first")] + [
                         (p, d) for d in ("second", "third", "fourth", "fifth")
                         for p in ("Proximal", "Middle", "Distal")] for s in ("left", "right")],
    "HAND_BONE": ["%s bone (%s)" % (k, s) for k in ("Scaphoid", "Lunate", "Triquetrum", "Pisiform", "Trapezium",
                                                    "Trapezoid", "Capitate", "Hamate") for s in ("left", "right")]
                 + ["%s metacarpal bone (%s)" % (k, s) for k in ("First", "Second", "Third", "Fourth", "Fifth")
                    for s in ("left", "right")]
                 + ["%s phalanx of %s finger of hand (%s)" % (p, d, s)
                    for p, d in [("Proximal", "first"), ("Distal", "first")] + [
                        (p, d) for d in ("second", "third", "fourth", "fifth")
                        for p in ("Proximal", "Middle", "Distal")] for s in ("left", "right")],
    # The brainstem is a midline structure: Z-Anatomy splits it into halves, but no side is claimed.
    "BRAINSTEM": [(n, None) for n in ("Midbrain (left)", "Midbrain (right)", "Pons (left)", "Pons (right)",
                                      "Medulla oblongata (left)", "Medulla oblongata (right)")],
    "AMYGDALA": ["Amygdaloid body (left)", "Amygdaloid body (right)"],
    "INSULA": ["Insula (Subcentral gyrus and ant. and post. sulci*) (left)",
               "Insula (Subcentral gyrus and ant. and post. sulci*) (right)"],
    "SKULL": ["Frontal bone", "Occipital bone", "Sphenoid bone", "Ethmoid bone", "Vomer", "Mandible"]
             + ["%s (%s)" % (k, s) for k in ("Parietal bone", "Temporal bone", "Maxilla", "Nasal bone",
                                             "Lacrimal bone", "Palatine bone", "Zygomatic bone",
                                             "Inferior nasal concha bone") for s in ("left", "right")],
    # No canon rows of their own: they belong to the composites below.
    "VERTEBRAL_COLUMN": ["Coccyx"] + ["Intervertebral disc %s" % d for d in (
        "C2-C3", "C3-C4", "C4-C5", "C5-C6", "C6-C7", "C7-T1", "T1-T2", "T2-T3", "T3-T4", "T4-T5", "T5-T6",
        "T6-T7", "T7-T8", "T8-T9", "T9-T10", "T10-T11", "T11-T12", "T12-L1", "L1-L2", "L2-L3", "L3-L4",
        "L4-L5", "L5-S1")],
    "THORACIC_CAGE": ["Costal cartilage of %s rib (%s)" % (k, s) for k in (
        "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth")
        for s in ("left", "right")],
}

# Branches that za_merge filed under their parent vessel. They have no canon row, so they are
# unlinked and a tap shows their own Z-Anatomy name.
UNLINK = ["Coeliac trunk", "Superior mesenteric artery", "Inferior mesenteric artery", "Inferior phrenic artery",
          "Left renal artery", "Right renal artery", "Left testicular artery", "Right testicular artery (right)",
          "Lumbar arteries (left)", "Lumbar arteries (right)", "Azygos vein"]

# Composite rows gather the atlas meshes of their member rows (and any named meshes); every mesh keeps
# its own link. Members are listed before the composites that use them.
COMPOSITE = [
    ("FOOT", ["TARSAL", "METATARSAL", "PHALANX_FOOT"], []),
    # The hand skeleton as BodyParts3D models it: metacarpals and phalanges (the carpals are the wrist).
    ("HAND", [], [n for n in LINKS["HAND_BONE"] if "metacarpal" in n or "phalanx" in n]),
    ("LOWER_LIMB", ["HIP_BONE", "FEMUR", "TIBIA", "FIBULA", "FOOT"], ["Patella (left)", "Patella (right)"]),
    ("LUNG", ["UPPER_LOBE_LEFT", "LOWER_LOBE_LEFT", "UPPER_LOBE_RIGHT", "MIDDLE_LOBE_RIGHT", "LOWER_LOBE_RIGHT"], []),
    ("VERTEBRAL_COLUMN", ["CERVICAL_VERTEBRA", "THORACIC_VERTEBRA", "LUMBAR_VERTEBRA", "SACRUM"], []),
    ("THORACIC_CAGE", ["RIB", "STERNUM"], []),
]

SIDES = ("left", "right")
_EMPTY_SIDE = {"fma": None, "parts": [], "atlas_only": True}


def _name_side(item):
    return item if isinstance(item, tuple) else (item, "auto")


def _plain(name):
    """atlas3d_sides.mjs drops the source's editing marks from the names: match with or without them."""
    return " ".join(name.replace("*", "").split())


def apply(m):
    """Rewrite the src-3 links and the canon atlas lists in manifest m (in place). Idempotent."""
    canon, parts = m["canon"], m["parts"]
    by_name = {}
    for i, p in enumerate(parts):
        if (p[10] if len(p) > 10 else 0) == 3:
            by_name.setdefault(_plain(p[1]), []).append(i)

    def one(name):
        ix = by_name.get(_plain(name))
        if not ix:
            raise SystemExit("za_links: no Z-Anatomy mesh named %r" % name)
        if len(ix) > 1:
            raise SystemExit("za_links: more than one Z-Anatomy mesh named %r" % name)
        return ix[0]

    level_parents = {e["parent"] for e in canon.values() if e.get("parent")}
    touched = set()
    side_of = {}
    for name in UNLINK:
        i = one(name)
        if parts[i][9] is not None:
            touched.add(parts[i][9])
        parts[i][9] = None
        parts[i][2] = ""        # za_merge stamped the parent's FMA (the aorta's), which also maps a tap to it
    for cid, names in LINKS.items():
        if cid not in canon:
            raise SystemExit("za_links: no canon row %r" % cid)
        touched.add(cid)
        for item in names:
            name, side = _name_side(item)
            i = one(name)
            if parts[i][9] not in (None, cid):
                touched.add(parts[i][9])
            parts[i][9] = cid
            side_of[i] = parts[i][11] if side == "auto" else side
    bad = touched & level_parents
    if bad:
        raise SystemExit("za_links: would rebuild level parent rows %s" % sorted(bad))

    def set_lists(e, allx, sides):
        e.pop("atlas", None)
        if allx:
            e["atlas"] = sorted(allx)
        for s in SIDES:
            se = e.get(s)
            if se is not None:
                se.pop("atlas", None)
                if se == _EMPTY_SIDE:
                    del e[s]
            if sides[s]:
                e.setdefault(s, dict(_EMPTY_SIDE, parts=[]))["atlas"] = sorted(sides[s])

    for cid in sorted(touched):
        e = canon[cid]
        mine = [i for i, p in enumerate(parts) if (p[10] if len(p) > 10 else 0) == 3 and p[9] == cid]
        sides = {s: [i for i in mine if side_of.get(i, parts[i][11]) == s] for s in SIDES}
        set_lists(e, mine, sides)

    for cid, members, names in COMPOSITE:
        e = canon[cid]
        allx = set(i for i, p in enumerate(parts) if (p[10] if len(p) > 10 else 0) == 3 and p[9] == cid)
        sides = {s: set(i for i in allx if side_of.get(i, parts[i][11]) == s) for s in SIDES}
        for mc in members:
            me = canon[mc]
            allx |= set(me.get("atlas", []))
            for s in SIDES:
                sides[s] |= set((me.get(s) or {}).get("atlas", []))
        for name in names:
            i = one(name)
            allx.add(i)
            if parts[i][11] in SIDES:
                sides[parts[i][11]].add(i)
        set_lists(e, allx, sides)
    return m
