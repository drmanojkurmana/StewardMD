# The shared patient (patient/*.glb, drawn by specialty-patient.mjs)
Made-up people. Body, clothes, eyes, face shapes and skeleton: MakeHuman and its asset packs, all CC0 (makehuman_system_assets, skins01,
skins02, hair01, shirts01, pants01, faceunits01 from files.makehumancommunity.org). Faces: painted with an image model from a flat render
of the same head, then projected back on to it. Dev only, nothing here ships.

Order (Blender 5.3 with the MPFB 2.0.18 extension; W = a work folder with dl/*.zip unpacked into the MPFB user data, out/ and raw/):
1. `build.py -- man|woman` makes out/<name>.blend  2. `look.py -- <name> <skin> <name>_l` sets materials and clothes
The inner ear: `labyrinth.py -- raw/lab.glb preview.png` (plain Blender), then gltf-transform to patient/labyrinth.glb.
3. `flat.py -- out/flat.png` renders the head for painting  4. `project.py -- painted.png flat.png tex.png` (on the _l file)
5. `export.py -- raw/<name>.glb 2048 tex.png`  6. `gltf-transform meshopt raw/<name>.glb patient/<name>-<n>.glb --level medium`

Served from R2 (Actions > App media upload, only = patient), not from the app bundle. Raise VER in specialty-patient.mjs with the number in the names.
Preview any state: test/patient-preview.html?who=man&view=face&s={"pose":"sitting","face":{...}}
