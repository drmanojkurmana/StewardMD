# Neûron (Neurology)

- Stage 1, 2026-12-24. Specialty-engine host like Otós: `neuron.js` (host), `neuron-loader.js` (only file at boot), `neuron-labs.js` (hub), `neuron-lesion.js` + `neuron-lesion-art.js` (Lesion Lab), `neuron.css`. Data in `neuron/`, model in `neuron-models/lesion.js`.
- On for everyone since 2026-12-24 (owner: "make neuron available to all"): `PUBLIC = true` in `neuron-loader.js`. `smd_neuron="0"` or `?neuron=0` hides it. The content is still an AI draft and every screen says so.
- It loads `otos.css` and `otos-labs.css` for the shared lab parts and sets its own colours. A change to those two files changes Neûron too.
- Lesion Lab: a lesion cuts pathways, every sign follows. 24 patients, 32 places, 12 lessons, English and Hindi. `neuron/lesion/truth.json` is the check table (tests only, not shipped).
- Stroke Lab is open: the owner approved it on 2026-12-24. It uses written CT reports until scans are approved.
- Question bank: `neuron-bank.js` reads the PrepNucleus subject `ss-neurology` through `PREP.loadItems`, so sign-in, fixes, withdrawn questions and the PrepPro free limit still apply. `neuron/decks/mcq/index.json` holds topic names and counts only: run `node tools/neuron-build-mcq.mjs` when the bank version in `prep.js` changes. No search, no picture questions, no overlay sets.
- Bedside tab: `neuron-bedside.js` + `neuron-bedside.css`, data `neuron/bedside.json`. Calculators and protocols are lifted above Neûron (`html.nrn-lift`), and its `back()` closes them first.
- All content is `ai_drafted`. Rules and check table: `docs/neuron/`.
- Tests: `test/neuron-*.test.mjs`, `test/run-neuron-lesion-ui.mjs` (uses `otos-harness.mjs`).
- 3D brain, 2026-12-25 (owner: "all models should look so real like real brain"): `neuron-brain.mjs` draws every level of the Lesion Lab from `neuron/brain/`. `neuron-lesion.js` calls it through `BR` and `brainUp()`; the old drawing stays in the page for screen readers and comes back when 3D fails or `localStorage.smd_neuron_brain="0"`.
  - Frame: millimetres, x is the PATIENT'S LEFT, y up, z front. Cuts are seen from below, like a scan. Zones in `cuts.json` are written for the left and mirrored by `placeAt()`.
  - Made by `tools/neuron-brain-src.mjs` (reads the Z-Anatomy FBX), `neuron-brain.py`, `neuron-cuts.py`, `neuron-spine.py`, then gltf-transform meshopt. Tracts and small nuclei on the cuts are PAINTED from standard anatomy, not taken from a scan. Not yet reviewed by a clinician.
  - Licence: adapted from Z-Anatomy and BodyParts3D, CC BY-SA 4.0. The credit under the case list and `neuron/brain/CREDITS.md` must stay, and changed copies carry the same licence.
- Single nerves, 2026-12-25 (owner: "both need to be improved"): `neuron-limbs.mjs` + `neuron/brain/limbs-1.glb`, a dissected body from Z-Anatomy (left half, drawn again as a mirror image). Choosing a nerve lifts off the muscles over it (cover bits in the corner colour), the lesion glows at its place on the nerve (`SITE`), and the nerve beyond it turns red. The order of the nerves is the same list in `neuron-limbs.mjs` and `tools/neuron-limbs.py`; a test holds them together. Made by `tools/neuron-limbs-src.mjs`, then `neuron-limbs.py`.
- 3D people, 2026-12-25 (owner: "perfect human 3d"): Neûron no longer fetches the people from R2. `neuron/people/man.glb` and `woman.glb` are in the app (man2 is man with another skin), each a whole body with two outfits: exam shorts (and a top for her) for power, reflexes, feeling and balance, T-shirt and trousers for the face, the eyes and the Stroke Lab. `P.dress("exam" | "dressed")` shows one. `patient/*.glb` are still the source, and Otós still uses them.
  - Made by `tools/patient/light-open.mjs`, `light-clothes.py` (cuts the clothes on the body itself: ease, hems, folds), `light.mjs` (fewer corners, baked light). A garment has the joints of the skin below it, so it follows every pose. Skin inside a garment is not drawn (bits in the corner colour).
  - Stool and reflex hammer: designed in 3D Builds ("Exam stool and reflex hammer"), `tools/patient/props.py` makes `neuron/people/props.glb`. A tap on a reflex brings the camera to the joint and the hammer strikes before the limb jerks (`swing`, `nearer` in `neuron-patient.js`, `HIT` in `neuron-lesion.js`). With reduced motion there is no hammer and no camera move.
  - The drawn face and the grey body are left only for a phone without WebGL2. The palate inset is `neuron/people/palate-{0,R,L}.webp` (R: the right side is weak), drawn by `tools/neuron-palate.html`.
- File budget of the module: 9 MB since 2026-12-25 (was 4 MB).

## Nerve Lab limbs (2026-12-25)

The drawn arm and leg are gone. `neuron/nerve/{armP,armD,legL,legM}.webp` are pictures of the shared patient's right arm (palm side, back) and right leg (outer, inner side), taken with `tools/neuron-nerve-limbs.html?who=man2&view=armP` (serve the repo; `window.png()`, `window.marks` = the joints). Left studies turn the picture over. Shock, recording and nerve positions (`AT` in `neuron-nerve.js`) are read off those joints; `PIC` says where a picture lies. Change the patient or the camera and both must be read again. The limb and its nerve fade out together at the near edge (mask `nnEdge`), so the pictures themselves are saved unfaded. Distances are kept to usual practice: median motor 5.8 cm, ulnar 7, peroneal 8, median and ulnar sensory 14 and 12, radial sensory 12, sural 14.
- **Cortex territories checked by number** (`test/neuron-brain.test.mjs`): each is one area in its place (anterior artery along the inner face and top edge, 19% of the surface). `innerPatch()` clears 507 corners of the hidden inner cut face that carried the outer territory's number.

## Brachial plexus (2026-12-26)

- The atlas source joins the plexus wrongly. `mend()` in `tools/neuron-spine.py` corrects it: axillary from the posterior cord, median from a lateral and a medial root, a posterior division from the lower trunk too. A test in `test/neuron-brain.test.mjs` walks from each nerve back to its roots.
- Root names sit at each root's own end, not beside the cord. The flat drawing (`neuron-lesion-art.js`, for a phone without 3D) follows the same connections.

See also [[Accessories]] (added 2026-12-27) for the Watch, AirPods, Pencil, camera and timeline tools that open from this module.
- Living patient, 2026-12-29: first lab in the list, and the face and eye figures of the Lesion and Stroke Labs. See [[Living Patient]].
