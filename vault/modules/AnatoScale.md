# AnatoScale

Multi-scale 3D anatomy and molecular viewer inside [[RadioAnatome]]. Connects whole body layers (including 201 named skeletal muscles), 6 regional organ dissections with FMA identifiers and verified CT/MRI deep links, and 16 molecular drug-target and organelle structures.

- **Entry points:** RadioAnatome catalog card `.atlas-as-card` (`data-atlas-act="anatoscale"`), `ANATOSCALE.open(opts?)`, `ANATOSCALE.openOrgan(id)`, `ANATOSCALE.openMolecule(id)`.
- **Files:** `anatoscale-loader.js` (ES5 boot stub), `anatoscale.mjs` (Three.js runtime and pure helpers), `anatoscale.css` (dark imaging room styles), `atlas/anatoscale/manifest.json`, `atlas/anatoscale/*.bin.gz` (26 gzipped packs, about 19 MiB; the app fetches them once and keeps them).
- **Pipeline:** `atlas-pipeline/anatoscale_pack.mjs` builds content-hashed `.bin.gz` packs, verifies every `ctLinks` entry against real `atlas/<module>/atlas.json` files, and writes `ANATOSCALE_PROVENANCE.md`.
- **Feature flag:** `smd_anatoscale` (default ON; `?anatoscale=0` or `localStorage.smd_anatoscale = "0"` disables).
- **Cache:** Dedicated `anatoscale-v1` via `SMD_THOREX_MODEL_CACHE`; never modifies `atlas3d-v1`. Skipped by `sw.js` fetch handler for `.bin.gz`.
- **Credits (shown on `#asInfo` only):**
  - `BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan`
  - `Molecular coordinate sets built from wwPDB entries (CC0), cited per structure.`
- **Tests:** `test/anatoscale.test.mjs` (unit and pack integrity), `test/run-anatoscale-ui.mjs` (headless CDP WebGL UI suite).

## Rebuilt models (2026-12-25)

The rainbow organs and the chalk-and-wig body are gone. Every organ and the whole body are new, from the Z-Anatomy atlas (CC BY-SA 4.0, itself based on BodyParts3D).

- **Build:** `atlas-pipeline/anatoscale_organs.py <work> <out> heart lungs liver gut organ brain body body_extra vessels muscles`, then `node atlas-pipeline/anatoscale_organs_pack.mjs <out>` (hash, manifest, provenance; removes the packs it replaces). `<work>` holds the atlas meshes read by `tools/neuron-limbs-src.mjs` as `mus bon ner ves vis lym joi` and `raw.glb` of `tools/neuron-brain-src.mjs`. `OLD=<folder>` must hold the packs of commit 3b5a26776 (jejunum, ileum, rectum, skin and nine small muscles come from there, fitted onto the new skeleton: `onto()`).
- **One frame:** cm, x patient's left, y up from the sole, z front, for organs and body alike. Only `organ` (viscera block) is centred at the origin. The older packs stood about 9 cm further forward.
- **Vessels** (`vessel()`): the atlas pieces are coarse cages. They are subdivided, fused as solids with soft forks, cut square, and given a wall. A vessel made any other way shows seams.
- **Colour** = data, not colour: r light that reaches the corner, g nearness to a vessel (fat) or tendon share, b edge or hollow, a tone. The file says so with `asset.extras.lit`. `_FIB` (muscles) = across, across, along (80 cm = 65535), muscle number.
- **Look:** `organ-tissue.mjs`, one physical material with a recipe per tissue (`KIND` maps a part key to it; a new key without an entry looks like white matter, the unit test catches that). Living colours are the default; the Color button lays the teaching colours over them.
- **Glass shell:** skull, teeth, ribs, sternum, costal cartilage, diaphragm. They throw no shade on what lies inside (`shell=` in `bake`).
- **Packs not yet on the media host:** in the app `fetchPackBytes` tries media.stewardmd.in, the bundle, then stewardmd.in. Upload the ten `glb-*` files to the media bucket under `atlas/anatoscale/` after a deploy so they come from the nearer host.
- Midline parts (aorta, venae cavae, valves) have side `M`; before they were labelled "Left aorta", "Right inferior vena cava".
- **Cost:** the heart and the body redraw all the time, so the shader counts. Heart 122 ms a frame before the rebuild, 564 with the first tissue shader, 250 now; body 162, 545, 312 (software renderer). Picture reads per dot went from up to 15 to 6; the whole body has no gloss layer (`far`). Not yet measured on a phone.
