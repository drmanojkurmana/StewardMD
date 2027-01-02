# Narkē dermatome body images

These scripts make `narke/derm/derm-front.webp`, `derm-back.webp` and `derm-side.webp`, and the label anchors and
colours inlined in `narke-explore-ui.js` (the `DERM` block). Nothing here runs in the app or in CI.

## Inputs (CC0)

- Base human mesh: MakeHuman `base.obj`, as shipped in the MPFB2 data inside the `anny` wheel on PyPI
  (`anny-0.6.2`, `anny/data/mpfb2/3dobjs/base.obj`; its `LICENSE.md` there is CC0 1.0).
- Shape targets: the MakeHuman macro targets in the `makehuman` wheel on PyPI (`makehuman-1.3.2`,
  `makehuman/data/targets.npz`). MakeHuman's assets are CC0.

Unzip each wheel into a folder and point `DERM_ANNY` and `DERM_MH` at them.

## Run

    export DERM_ANNY=/path/to/anny-wheel DERM_MH=/path/to/makehuman-wheel DERM_WORK=/tmp/derm
    mkdir -p $DERM_WORK/out
    python3 joints.py                 # joint centres after the male morph
    python3 export.py $DERM_WORK/out   # the three images and derm-meta.json
    python3 genjs.py                  # COL and VIEWS for the DERM block in narke-explore-ui.js
    python3 comp.py T10 front,back preview.png   # a preview, painted the way the app paints

## Encoding

Each image is lossless WebP, 500 by 1200 (side 330 by 1200). Red is diffuse shading, green is the dermatome code
times 8 (0 plain skin, 1 to 29 for C2 to S5), blue is highlight and rim light, alpha is the silhouette. The app
colours the pixels by level on a canvas.

## The map

`classify.py` assigns each surface point a dermatome after Keegan and Garrett (Anat Rec 1948;102:409-437) as drawn in
Morgan and Mikhail: C2 to C4 neck and cape, T4 nipples, T6 xiphoid, T10 umbilicus, L1 inguinal crease, L4 medial leg,
L5 dorsum of the foot, S1 lateral foot and heel, S2 posterior thigh, S3 to S5 saddle. The face (trigeminal) stays
uncoloured. Real dermatomes overlap and vary between people.
