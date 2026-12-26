# AnatoScale

Multi-scale 3D anatomy viewer inside [[RadioAnatome]]. Tabs: Body / Organs / Cell (Mol and muM-Atlas removed 2026-12-25/27; Cell keeps mitochondria + endoplasmic reticulum only, old `openMolecule` calls open the whole body). Connects whole body layers (including 201 named skeletal muscles) and 6 regional organ dissections with FMA identifiers and verified CT/MRI deep links. Selected structures can be Removed (sheet button) so taps pass through to deeper structures; per-item Restore chips, Show all, and Reset bring them back.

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
- **Cost:** the heart and the body redraw all the time, so the shader counts. Heart 122 ms a frame before the rebuild, 564 with the first tissue shader, 126 now; body 162, 545, 198 (software renderer; no phone measured). Placing the labels costs about one frame more, once, when the view comes to rest. Picture reads per dot went from up to 15 to 6; the whole body has no gloss layer (`far`). Not yet measured on a phone.
- **Labels are tied to what shows:** `placeLabels()` draws the view once more, unseen, at screen resolution (a coarser picture let fine arteries slip between its dots), with one flat colour per part, when the view comes to rest, gives labels only to parts that show in it, and pins each line to a corner of its own part. `labelProof()` (in `_state`) casts a ray under each line's end and says which part it meets; the screen suite asks it for all six organs and the body in both themes. A name proves nothing if the part itself is cut wrongly: the ray check passed while patches of "motor cortex" lay in the prefrontal region.
- **Brain regions** come from the gyri of the atlas (`LOBE`, `regions()`), with borders in the sulci and islands removed. Two atlas names mislead: `Paracentral_sulcus` lies in the middle frontal gyrus, and `Insula_(Subcentral_gyrus...)` is outer cortex. The paracentral lobule is split at the central sulcus. A unit test keeps the order frontal, motor, sensory, parietal, occipital.
- **Glass:** skull, ribs, sternum and costal cartilage (`SHELL_KEYS`) turn to glass with Shell, and eyes, teeth and nose are not shown then; their depth is laid first so only the nearest layer shows. The diaphragm is not glass: it is muscle with its own fibres and central tendon.
- **Two shades per corner:** `lit.r` among the neighbours, `lit.a` alone. A part that is isolated, chosen or pulled apart uses the second one (`uAlone`); before that the liver's shade stayed on a lone stomach and looked like a hole. Parts with fibres keep their tone in `lit.a`.
- **Names:** a fourth field in a node's name is its label as shown. The two livers are named by segments, because the parts are cut along the segments and not at the falciform ligament.
- **Phones:** chips and control bar wrap; nothing scrolls sideways except the list of molecules. Paused, the ECG shows a still strip of beats, never a flat line.
- **Replaced packs** stay in the repository until the owner says otherwise; `build-www.sh` ships only those the manifest names.
- **The stomach is ours** (`stomach()`, axis `GASTER`): the atlas has a balloon 9 cm across without a notch. A J with cardia, fundus, body, antrum and pylorus as named parts, cut by planes, and the gastric and gastro-omental vessels along its curvatures; used in the GI tract, liver, viscera block and body.
- **Cut ends:** `cut|M||...` parts are the pale rings where vessels and the lone stomach are cut; the heart's caption says so. The great vessels go to their first branches: both brachiocephalic veins, azygos, carotids, subclavians, lobar pulmonary arteries, two tributaries to each pulmonary vein.
- **Motion** (`swell`, `swellPart`): about the organ's own middle. The body's zero lies at the soles; scaling from there lifted the heart by centimetres at every beat.
- **Scale bar** (`trueScale`): a real length for body and organs, following the zoom. It used to be a fixed drawing with a number per organ. Molecules still have a fixed label.
- `_NRM` holds the normals of a tree split into named pieces, so the light runs on across the split.
- **The lone stomach is opened** (`window()` in the pipeline, keys `opened`, `mucosa`, "Cut wall of stomach"; GI tract only): isolating the stomach swaps the whole model for one with a window in the front wall, so wall thickness, rugae and the angular notch are seen. `isosplit()` cuts the borders exactly along the crease. `standsAlone()` decides what shows.
- **Label places** (`findSlots`): each label takes the place at either edge that hides least of the model, off the ECG card, the other labels and their dots.
- **Blood** (`blood`): a dark face just inside every cut vessel; the descending aorta ends behind the heart and carries four pairs of intercostal arteries.
- **The heart's base:** low cuffs of fat (`fat|M||...`) round the roots of the pulmonary trunk and aorta close the gap to the ventricles, vessel roots are not darkened (long triangles there turned the baked shade into sawteeth), and thin fat runs along every coronary branch.
- **What is not drawn:** backs of closed parts (`bothSides`: both sides only when pulled apart, alone or see-through), valves and papillary muscles of the closed heart, the brain inside the solid skull (`isBuried`). Left to itself the model is redrawn 30 times a second, under a finger at full rate.

## Joins, solids and labels (2026-12-26)

- **Rebuild first, then edit.** Building an organ unchanged gives the same parts and triangle counts as the pack in the app (corners within 1 mm), so a difference after an edit is the edit. Four organs build side by side in 40 s. The sources (Z-Anatomy FBX files) are on the owner's SSD in `zanat-dl`; `raw.glb` comes from `tools/neuron-brain.py <work> raw.glb cortex,cerebellum,stem`.
- **Duodenum** (`duodenum()`): the atlas's opens to the front, where its own stomach stood, so ours ended blunt beside it. A cap now runs from the pylorus back and up to the neck of the gallbladder, then down into the atlas's descending part.
- **Bile duct** (`bile_duct()`): ours. The atlas's runs in front of the pancreatic head and ends on the outer wall of the duodenum; the true one passes behind the cap and the head to the papilla on the inner wall.
- **Heart** (`grooves()`): the atlas's chambers do not touch everywhere, and a slit beside the anterior descending artery showed right through. What lies between two chambers within 4 mm is filled with fat whose rim dives under the muscle. The right coronary artery starts inside the aortic wall. The last centimetre of the atlas's right atrium is a caval sleeve and is named so; the auricles are named pieces.
- **Liver halves** are cut by one plane laid through the atlas's segments (Cantlie's line) and are solid. The caudate lobe lies on them as a lid.
- **Borders** between named pieces of one surface: `shared()` cuts along a smooth line. Do not go back to one name per triangle: a chosen part then has a torn edge.
- **Pins** (`placeLabels`, `faceAt`): the widest place that shows, on the middle of a face. A pin on a bare corner failed the proof in one theme and passed in the other, because a line through a corner can slip between two faces.
- **Label places** (`findSlots`): three rounds, each label with all the others in place; crossing lines and lines under another label cost.
- **Zoomed pages:** `home.js` zooms the document on small phones and by the display setting. `getBoundingClientRect` is in zoomed dots, styles are not: `unzoom()`.
- **Bars:** chips stand three by three, sliders and Target share the second row. Upright tablets (768 to 1099) have no parts rail: it covered half the model, and the side panel lists the parts.
- **Never on screen:** exception text, our own part keys (`FMA7197-rightLobe`), triangle counts.
- Right after a tap the sheet has not slid yet: a test that waits for "framed for the free space" is satisfied at once. Wait for the movement itself.
