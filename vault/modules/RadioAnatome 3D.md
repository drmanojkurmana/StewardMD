# RadioAnatome 3D (BodyParts3D layer)

The 3D Anatomy layer INSIDE [[RadioAnatome]]: TWO bodies on the SAME canonical ontology as the
CT/MRI slice modules, so a structure links both ways between a 3D mesh and the slices that pin it.
- **Reference body** (BodyParts3D 4.0, CC BY 4.0, packaged by Human Atlas): 2,227 meshes, whole body.
- **Living-patient CT body** (added 2026-09-06): 38 organ surfaces meshed from the expert
  TotalSegmentator masks of subject s0108, the SAME scan the three `ct-live-torso-*` modules show.
  A slice opened from those modules lands on this body with the CT image drawn as a textured cut
  plane through the meshes at exactly that level (72 registered planes); a slider walks the slices.

- **Atlas body (2026-12-09, DEFAULT body):** fourth source `"atlas"`, part flag 3, `canon[cid].atlas` (+ sided). Z-Anatomy
  (LluisV/Z-Anatomy, PC-Version `Resources/Models/FBX`, **CC BY-SA 4.0**, built on BodyParts3D) re-exported: 2,913 parts,
  8.2M source triangles simplified to 1.54M (ratio 0.15, error 0.006), 62 chunks, 19.4 MB gz (default view without
  muscles ~14 MB). Same frame as BodyParts3D (kidney centres within 3.3 mm, checked by `za_merge.py prep`), so CT links
  and cut planes need no fit. Coloured by TISSUE, not system: each part is split per material into sub-meshes (muscle
  belly vs tendon, bone vs cartilage) that share its part index; chunks carry `tint`, `manifest.tints` maps tint to colour,
  `drawScene` uses it. Parts span several chunks, so `iStart/iCount` is the FIRST sub only (unused at runtime).
  Chain: `blender -b --factory-startup --python atlas-pipeline/za_export.py -- <fbx dir> <work>` →
  `python3 za_merge.py prep --work <work>` → `MESHOPT_DIR=<dir> node pack3d.mjs live --in <work> --out <dir> --base 2408
  --prefix za- --json za.json --ratio 0.15 --error 0.006` → copy `za-*.bin.gz` + `za.json` into `atlas/3d` →
  `python3 za_merge.py merge --base 2408 --write` (idempotent, proves nothing else moved). Skipped from the FBX: label
  objects (`.j`/`.i`), muscle ATTACHMENT patches (`.o*`/`.e*`, origin/insertion areas painted on the bones; a future
  "show attachments" feature), cross-section helpers. 137 fascia-only parts (fasciae, pleura, omenta, bursae) start
  hidden (`manifest.atlas.hide`, the Layers > Membranes switch, same mechanism as the living-CT bowel). STATE_W is 128
  (5,321 parts > 4,096). Search on the atlas body lists only atlas meshes + CT structures; selecting a reference-body
  part or concept switches body. Licence: CC BY-SA 4.0 credit on the About screen and in snapshots; the adapted models
  are share-alike. Before: BodyParts3D looked blocky (one colour per system, no liver/lung surface).
- **Z-Anatomy links (2026-12-15):** `atlas-pipeline/za_links.py` holds the curated canon -> exact Z-Anatomy mesh table,
  the UNLINK list (branches za_merge filed under their parent vessel; their stamped parent FMA is cleared too, or the tap
  still lands on the parent through `fmaToCanon`) and the COMPOSITE rows (foot, hand, lower limb, lung, spine, thoracic
  cage gather their members' meshes). It runs inside `levels.py` (`--write` / `--check`), so after `za_merge.py merge`
  ALWAYS run `levels.py --write`. 108 of 132 canon rows show on the atlas body. Still unlinked: brain lobes and cortex,
  cerebellum, regions, a few with no Z-Anatomy mesh (ileum, caecum, rectum).
- **Flag:** `smd_atlas3d` · default **ON** (owner's 2026-09-04 no-per-device-gating order) · `?atlas3d=0` / `localStorage smd_atlas3d=0` closes it per device · `DEFAULT_ON` constant in `atlas3d.js`
- **Entry points:** "3D Anatomy" card at the top of the RadioAnatome catalog · "3D" pill on a slice sheet (only when the structure maps) · `ATLAS3D.open({canon:"KIDNEY"})` / `{region:"BRAIN"}` / `{partId:"FJ3145"}`
- **Files:** `atlas3d.js` (renderer + UI, ES5, no three.js) · `atlas3d.css` · `atlas/3d/manifest.json` (parts, concepts, systems, canon map, CT/MRI links, `sources`, `planes`, `lod`) · `atlas/3d/index.json` (canonical → kind, 2 KB) · geometry chunks: `<system>-N.bin.gz` (27 reference, 31.8 MB) · `<system>-N.lo.bin.gz` (20 reference LOD at 60% of the triangles, 19.6 MB) · `live-<system>-N.bin.gz` (11 living-CT, 4.5 MB) · `atlas/3d/live.json` + `lod.json` (pipeline outputs merged by the importer) · `atlas/3d/provenance.json`
- **Chunk filenames are content-hashed** (`<id>.<sha256[:8]>.bin.gz`, written by `pack3d.mjs` and `bp3d_import.py` since 2026-09-25). NEVER upload different bytes under an existing R2 key: native builds fetch geometry ONLY from R2 and check sizes against their BUNDLED manifest. On 2026-09-06 re-meshed living-CT chunks were uploaded under the old names without the matching manifest reaching main, and every native install without cached geometry got "3D chunk size mismatch" on the Living CT body for 19 days. Deploy order for new geometry: upload the new hashed files to R2 FIRST, then ship the build whose manifest names them; never delete the old keys (installed apps still use them).
- **Hosting:** geometry is served from the R2 bucket `stewardmd-models` under `atlas3d/` at `https://models.stewardmd.in/atlas3d/<file>` (`R2_BASE` in `atlas3d.js`; `dataBases()` tries same-origin first on the web, R2 only natively). Upload with `npx wrangler r2 object put stewardmd-models/atlas3d/<file> --file atlas/3d/<file> --content-type application/gzip --remote` for every `*.bin.gz` after a pipeline run. The files are ALSO committed (repo = source of truth; Pages serves them same-origin on the web).
- **Pipeline:** `atlas-pipeline/bp3d-map.json` (HAND-CURATED canonical ↔ FMA mapping) → `atlas-pipeline/bp3d_import.py --src <human-atlas checkout> --write` → `atlas-pipeline/ontology.py --write` (merges `bp3d` + the `3D` modality into `ontology.json`). Living body: `atlas-pipeline/live3d.py --work atlas-pipeline/work/tsd --out <dir>` (marching cubes on the masks + slice-plane registration; needs the `.venv` with nibabel/scipy/skimage and the downloaded s0108 volumes) → `node atlas-pipeline/pack3d.mjs live --in <dir> --out atlas/3d --base 2227` (meshoptimizer simplify + pack) → `bp3d_import.py --write` picks up `live.json`. LOD: `node atlas-pipeline/pack3d.mjs lod --out atlas/3d` (writes `lod.json` + `*.lo.bin.gz`), then `bp3d_import.py --write`.
- **Provenance / licence:** `HUMAN_ATLAS_PROVENANCE.md` (repo root) — upstream commit, checksums, rejects, modifications, the verbatim CC BY attribution
- **Tests:** `test/atlas3d-data.test.mjs` (57) · `test/atlas3d-pure.test.mjs` (57) · `test/run-atlas3d-ui.mjs` (140, real headless WebGL via SwiftShader; serves on 8995; `CDP_PORT=<port>` picks the Chrome debug port and refuses a busy one, `SHOTS=<dir>` saves screenshots)
- **Whole body source (2026-11-12):** third body, `"body"`, part flag 2, `canon[cid].body` (+ sided). 115 surfaces of
  TotalSegmentator s1045 (no-pathology polytrauma, contrast, skull vertex to mid-thigh; s1397 rejected: meta.csv "tumor,
  bones"). Chain: `tsd_living.py --subject s1045 --group live-body --prefix ct-live-body --contrast --axial-slices 96 --write`
  → `living.py --group live-body --write` → `body3d.py` (marching cubes in `living.tsd_frame`, so planes and meshes
  coincide by construction) → `MESHOPT_DIR=<dir with meshoptimizer> node pack3d.mjs live --in work/body3d --out atlas/3d
  --base 2293 --prefix body- --json body.json --ratio 0.22` → `body_merge.py --base 2293 --write` (idempotent; proves
  nothing outside the body moved; regenerates links). Does NOT need the Human Atlas checkout. 14 chunks, 7.1 MB gz,
  572k triangles. Structures with no BodyParts3D row (thyroid, carotids, subclavian, brachiocephalic vessels, SVC,
  trachea, right upper lobe, humerus, scapula, pulmonary vein) are canon kind `"live"` (body parts only) and stay in
  `bp3d-map.json _pending_3d`. Frame y runs 0 (thighs) to 0.966 m (vertex); the shell fades only at the thigh cut
  (`shellFade()` / `uShellY`).
- **Native geometry fallback (2026-11-12):** `dataBases()` natively = R2, then `https://stewardmd.in/atlas/3d` (the
  committed copy Pages serves). New chunks therefore load on phones once merged to main even before the R2 upload;
  still upload them (`wrangler r2 object put stewardmd-models/atlas3d/<file> ... --remote` for every `body-*.bin.gz`).
- **Immersive CT (2026-11-12):** `ATLAS3D.openImmersive()` / `open({immersive:true})`, flag `smd_atlas_imm` (default ON,
  `?immersive=0` kills it per device, needs `smd_atlas3d` too). Living body on top, `ct-live-torso-axial` underneath, one
  slider for both. `st.imm` holds its state. `clipPlane()` always cuts ABOVE an axial slice here (+y is superior), and
  render pass 5 redraws only the cut-away half at `st.imm.above` alpha (the "Above the slice" slider). Selection never opens
  the sheet or moves the camera in this mode; a 3D tap selects the whole canonical structure so it matches the CT pins.
  CT taps resolve to the nearest pin within 40 px (pins are points, not masks). Reads `atlas/<module>/atlas.json` +
  `modules.json` (both bundled by build-www). Tests: `test/atlas-imm.test.mjs` (27, pure + data contract),
  `test/run-atlas-imm-ui.mjs` (43, real WebGL + real touch on the CT, `CDP_PORT`/`BASE`/`SHOTS` like the 3D test).
  Not copied from 2Doctor (decision 2026-11-12). Opens on the WHOLE BODY (`IMM_MODULES`), chest level, with
  Whole / Head / Neck / Chest / Abdomen / Pelvis chips (`immRegionSlices`: middle of the slices pinning brain, thyroid,
  heart, kidney, bladder) and a camera that follows the cut (`st.imm.follow`, `immFollow()`); the torso version opens
  from the Living CT tools (`immopen` carries `data-m`).
- **Premium pass (2026-09-25):** WebGL context restore in place (plus a fresh canvas if never restored), per-chunk failure with Retry, byte progress, first-open gesture hint (`smd_atlas3d_hint`), X-ray slider + per-structure Fade, Undo, free Axial/Coronal/Sagittal cut plane, saved views (`smd_atlas3d_views`), snapshot/share with the CC BY credit drawn into the PNG (never in the DOM), Find it quiz, Taubin-smoothed living surfaces + fresnel skin.
- **Status (2026-09-06):** built + RUN ON THE iPhone 15 Pro (build a3d8, iOS 27). Living body (66 parts: organs + skeleton + skin shell) streams in ~2 s from R2, 60 fps, cut planes register on the meshes, no JS errors. Reinstall after each web change: `build:www` → `cap copy ios` → rebuild `App` scheme → `devicectl uninstall` + `install` (wipes device-local data).

## Numbers

| | |
|---|---|
| Meshes imported | 2,227 of 2,234 (7 exact duplicates rejected) |
| FMA concepts | 3,432, all preserved |
| Canonical structures | 86 = 58 full mesh + 9 partial + 6 related-only + 6 container (region/system) + 7 unmapped |
| Living-CT surfaces | 66 = 38 organs/vessels/muscles + 27 skeleton (T10-L5+S1, sacrum, lower ribs, hip bones, femurs) + 1 body-surface shell; 6.7 MB gz |
| Registered slice planes | 72 = 24 × 3 living-torso modules (axial: 19/22 confident slices on a linear fit, rest interpolated; coronal/sagittal 24/24) |
| CT ↔ 3D linked | 43 canonical structures (38 before the living body) |
| MRI ↔ 3D linked | 13 |
| Triangles | 2,288,268 (upstream simplified 0.2%) |
| Bundled natively | manifest 724 KB + index 2 KB + js/css ~55 KB; geometry streamed from `stewardmd.in` |

## Gotchas

- **The living-torso cut planes come from `atlas-pipeline/living.py`, not a fit.** Until 2026-09-25
  the axial quad was framed on the full 288x288 grid while the module is a 277x240 crop, and slice
  levels came from a linear fit: worst corner error 39.2 mm axial. A test now binds every plane to
  the slice's `q` frame in `atlas.json`, and each plane carries the exact `img` it textures
  (`loadSliceTexture` falls back to `/atlas/<m>/NNN.webp` for old bundled manifests).
- **A cached chunk that decompresses to the wrong size is purged and fetched once more.** The
  on-device cache (`SMD_THOREX_MODEL_CACHE`) is read BEFORE the network, and the 2026-09-06
  mismatched bytes were valid gzip, so phones that opened Living CT during the outage cached them
  and kept failing even after R2 was restored (2026-09-25). `loadChunk` now clears `atlas3d-v1` and
  refetches on a size mismatch; the headless test plants a wrong-size chunk and proves recovery.
  Installed builds without this fix recover only by reinstalling or clearing app data.
- **`clearModels({cacheName})` must stay scoped.** It used to delete ThoreX's shared IndexedDB on
  every call, so one bad 3D chunk purged ThoreX's models. Fixed in `thorex-model-cache.js`.
- **A fetch from a closed session is dropped** (`session` counter bumped by `close()`); context
  loss keeps the session so the restore still receives in-flight chunks.
- **BodyParts3D "isa" has NO liver, lung or lung-lobe surface** — only the biliary tree,
  bronchial tree and caudate lobe. LIVER / LUNG / the four lobes are `kind: related` in the
  map: the sheet says so and never claims the mesh IS the organ. HEART is `partial` (chambers,
  atrial walls, one ventricular wall, valve leaflets; no closed surface). Do not "fix" these by
  mapping the vessel tree as the organ.
- **The living body needs a frame to read as a patient.** As shipped first it was ~38 organs
  floating in black (rated 0.5/10). `live3d.py` now also meshes the skeleton from the s0108
  masks (bones under 400 voxels are scan-edge fragments, skipped) and a body-surface shell by
  thresholding the CT (HU > -350). The skin is drawn as a translucent OUTLINE in its own render
  pass (a Layers > Body outline switch, `st.shell`), faded out over the scan's cut top/bottom
  edges so it reads as a body, not a tube. Small bowel / colon / duodenum are hidden by default
  (`LIVE_BOWEL` in `atlas3d.js`, a Layers > Bowel switch), the way the reference body hides
  muscles + skin, because they wrap every organ from the front.
- **iOS WebKit redraw gotchas (all fixed, worth knowing).** (1) A chunk or the slice image that
  finishes loading AFTER the open camera glide settled must schedule its own frame — the code
  calls `invalidate()`/`settleFrames()`, never a bare `st.dirty = true`. (2) The slice texture
  must upload on texture unit 1 and rebind the state texture on unit 0; leaving the slice image
  on unit 0 made the vertex shader read it as part state and discard every mesh (the user saw a
  bare CT slice with no organs). (3) `requestAnimationFrame`-driven redraws still presented the
  stale frame on iOS 27, so `settleFrames()` redraws from `setTimeout` callbacks at 60/250/700/
  1500 ms via a direct `tick()`. Debug these with `test/ios-webkit-cdp.mjs` + `Page.snapshotRect`
  over USB; a frame read back by `readPixels` can be correct while the presented frame is stale,
  so screenshot, don't just sample pixels.
- **The living-CT body fills the BodyParts3D organ gap**: a
  `related`-only structure with a living surface auto-switches to the Living CT source
  (`partsForCanon` in `atlas3d.js`), so selecting LIVER shows a real liver.
- **Living-volume axes were MEASURED, not read from the header.** The s0108 NIfTI affine says
  RAS, but the liver mask sits at z≈50 and the prostate at z≈254: z index 0 is SUPERIOR. +x is
  the patient's right (liver x≈200, spleen ≈70), +y anterior (bladder vs spinal cord). The viewer
  frame is BodyParts3D's: +x = patient LEFT (its left kidney is at +x), so `live3d.py` negates x
  and flips the marching-cubes winding (three reflections). Re-check with mask centroids, never
  with `aff2axcodes`, if the source volume ever changes.
- **The coronal/sagittal `live_*_seg.nii.gz` are transposed CROPS with in-slab flips**
  (coronal: z reversed; sagittal: y and z reversed), recovered by exact slab equality on two
  labelled slabs (edge slabs are empty and match everything, which mapped every slice to index 0
  in the first attempt). `plane_for()` derives each plane's `tl/u/v` from the SAME display chain
  the pipeline draws with (`to_display = flipud(slab.T)`), so texture and meshes coincide.
- **The living-torso 2D modules show the patient's RIGHT on the image's RIGHT** (liver at column
  205 of 277 in the displayed coronal slab; `orient.to_display` keeps X unflipped) in the FILES.
  Since 2026-09-25 the 2D viewer mirrors axial + coronal at display time (`flipX` in
  `modules.json`, evidence in `docs/radioanatome/ORIENTATION.md`), so the student sees
  radiological convention with R/L edge letters. The files and the 3D cut-plane textures stay
  unflipped; the 3D plane shows the slice in true 3D orientation.
- **Cut plane rendering:** `clipPlane()` discards the half of the body on the camera's side of
  the plane, the slice quad is drawn at 88% alpha, then the SELECTION is redrawn as a 42% ghost
  with depth test off (pass 3), so the selected structure stays readable through the slice
  (without it a coronal cut hid the liver entirely).
- **LOD:** `*.lo.bin.gz` (meshoptimizer `simplify`, 60% triangles, error 0.004) is the default on
  touch devices (`isTouch()`), full detail on desktop; the Layers panel switch persists in
  `localStorage smd_atlas3d_lod`. The reference body and (since 2026-12-17) the Atlas body have LOD sets;
  the living bodies have one level. Atlas LOD: `MESHOPT_DIR=<dir with meshoptimizer> node atlas-pipeline/pack3d.mjs
  atlas-lod --out atlas/3d --error 0.006` (one `za-*-lo.<hash>.lo.bin.gz` per full atlas chunk, same system + tint,
  simplified per part inside each chunk; 1.54M -> 0.92M triangles, 19.4 -> 11.8 MB gz) then
  `python3 atlas-pipeline/za_merge.py lod --write` (-> `manifest.atlas.lod`, each chunk carries `of` = its full chunk).
  `atlasLod()` in atlas3d.js uses it only when it covers EVERY full atlas chunk, so a stale LOD after a Z-Anatomy
  rebuild falls back to full detail instead of showing a body with pieces missing. meshoptimizer 1.3.0 was installed
  outside the repo (`/tmp/meshopt`), not in package.json. New `.lo.bin.gz` files also need the R2 upload below;
  until then phones fetch them from the committed copy (`dataBases()` fallback).
- **Whole-body living-CT model OFF by default (owner, 2026-12-17):** flag `smd_atlas3d_wholebody` / `?a3dbody=1`,
  default off (`BODY_DEFAULT_ON` in atlas3d.js). `withoutBody()` strips the `body` source, its chunks (src 2), its
  CT planes and `canon.*.body` before `parseManifest`, so the Whole body tab, whole-body meshes in search, Show in 3D
  at a whole-body slice and the whole-body Immersive all go; Immersive CT opens on the living torso. The 2D
  whole-body CT modules (and their T1-L5 / rib labels) stay. The data stays in the manifest, so the flag brings it
  back on one device. The reference/atlas all-regions chip reads "All" while it is off.
- **Search is unified:** a query lists the RadioAnatome structure (CT/MRI) first, then FMA
  concepts, then meshes; the pure test pins that order.
- **Human Atlas mis-files brain ventricles as `cardiac`** (and choroid plexus / flexor
  retinacula / lacrimal bones under `sensory`). `bp3d-map.json._system_corrections` relabels 11
  parts on import; `test/atlas3d-data.test.mjs` asserts the ventricles are nervous.
- **Names do not match across vocabularies.** TotalSegmentator `autochthon` = FMA iliocostalis +
  longissimus + spinalis + semispinalis; SynthSeg `ventral DC` has no FMA id; our COLON has no
  sigmoid in BP3D. Every row in `bp3d-map.json` was chosen by reading the concept's element
  list — never add a row by name similarity.
- **Laterality lives only on the 3D side.** RadioAnatome asserts no side (Visible Human), so
  the canonical id stays unsided (KIDNEY) and the map carries `left`/`right` FMA children; the
  sheet offers Left / Right / Both pills. Do not mint KIDNEY_LEFT in the ontology for this.
- **No three.js, on purpose.** The app is buildless ES5; three.js is ESM-only since r160 and
  ~650 KB. The WebGL1 renderer in `atlas3d.js` needs `OES_element_index_uint` and vertex texture
  fetch (both universal on iOS/Android WebViews). Picking is a colour-ID render pass +
  `readPixels`, not CPU raycasting.
- **Selection uses a two-pass ghost render** (selection opaque, everything else at 16% alpha
  with depth writes off) so an organ behind the colon is visible when the CT side highlights
  it. Without it the kidney selection was invisible from the front.
- **Muscles and skin are OFF by default** (muscular = 20 MB raw / 656k triangles; skin occludes
  everything). Layers panel turns them on and lazy-loads their chunks.
- **Geometry is NOT in the native bundle and NOT in the SW cache.** `build-www.sh` copies only
  the two JSONs; `dataUrl()` rewrites `/atlas/3d/*.bin.gz` to `https://stewardmd.in` natively;
  `sw.js` skips those paths so a CACHE bump never re-downloads 31 MB.
- **`.bin.gz` may arrive raw or gzipped** depending on the host's Content-Encoding; `inflate()`
  accepts both by comparing the byte length to `chunk.bytes`. Needs `DecompressionStream`
  (iOS 16.4+, Chrome 80+); otherwise the layer shows an error, never a blank canvas.
- **Attribution renders ONLY on the 3D About screen** (same rule as the atlas info screen), and
  the string must stay verbatim: "BodyParts3D, © The Database Center for Life Science licensed
  under CC Attribution 4.0 International" (licence page mandates it). The UI test asserts it
  appears exactly once.
- **`ATLAS.back()` delegates to `ATLAS3D.back()` first**, so swipe-back / Escape unwind About →
  Layers → search results → sheet → 3D layer → then the atlas. `ATLAS.openAt(module, sid, slice)`
  is the deep link the 3D rows use; it LOCKS the structure.
- **The 3D sheet resizes by drag** through `ATLAS._bindSheetDrag` (`sheetEl()`); tapping the grab handle or the
  title also toggles `.full`. Peek height is 330 px so CT/MRI rows show.
- **Canvas taps must divide out the Display zoom.** `home.js` zooms the whole document, so the canvas bounding rect is
  in zoomed px while `clientWidth` and the backing store are not. `bindInput pos()` scales by `rect.width/clientWidth`
  (fixed 2026-11-12; before that every pick landed off by the zoom factor).
- **The whole body is heavy under SwiftShader.** A synchronous `readFrame` of the full body has taken ~30 s headless and a
  camera glide many seconds; UI tests wait with long `settled()` timeouts. That is software GL, not a phone number.
- **23 ribs on the whole body, not 24:** s1045's right 12th rib mask is a 182-voxel fragment under `body3d.py`'s 400-voxel floor.
- **Two SwiftShader suites at once starve each other.** Running `run-atlas3d-ui.mjs` next to `run-atlas-ui.mjs` failed
  the 3D suite's first open; alone it was clean. Run the WebGL suites one at a time.
- **Headless test needs SwiftShader flags** (`--use-angle=swiftshader --enable-unsafe-swiftshader`);
  with `--disable-gpu` alone WebGL is absent and every 3D check fails. A render+pick pass is
  ~600 ms there; that is software GL, not a device number.
- **A test that writes `st.cam` must wait for `settled()` first.** A glide in flight (`st.camTo`)
  overwrites `st.cam` every frame, and under SwiftShader a glide outlasts several test steps. The
  saved-view checks wrote `yaw = 1.1` mid-glide, saved a 0.78 frame instead, and failed on every
  headless run until 2026-09-26. The app was fine; nobody can save a view inside a glide.

## Living surfaces (2026-12-25)

- `atlas3d.js` draws with the tissue recipes of `tissue-core.mjs` (shared with [[AnatoScale]]): bone, muscle with fibres, bowel, vessel wall, nerve, cartilage and so on, chosen by the chunk's `tint` (`TINT_KIND`) or its system (`SYS_KIND`). Same geometry, part state, picking, passes and cut planes: only the colour and light part of the fragment shader is replaced (`realShaders`).
- **Fibres** run along each part's long axis, worked out on the phone from the part's own corners (`axisOf`) and kept in a second 128 x 128 texture.
- **Soft contact shadows** come from a half-size depth pass (`WEBGL_depth_texture`), a shadow pass that looks round each point on the open side of its surface, and a smoothing pass that stops at edges (`AO_FS`, `AO_BLUR`); the tissue shader then reads one value. They wait while chunks load, are reused while nothing moves, and on a slow phone step down while the body turns: first no shadows, then no fine surface (`st._slow` 1, 2). Everything is back 140 ms after it stops.
- **Off switch:** `localStorage.smd_atlas3d_real = "0"` draws the plain surfaces. The same happens by itself when the module cannot be read, a shader does not compile or the phone lacks `OES_standard_derivatives`.
- A comment inside a shader string swallows the rest of its line: put comments outside the strings.
- **Cost, measured (software renderer, reference body, 430 x 594):** plain surfaces 302 ms a frame, first version of these 1,190, now 680; with a structure selected 0.61 s, then 6.6 s in the first version and 3.7 s in a half-fixed one, now 0.50 s; click to share from rest 645 ms, 6.7 s and 3.6 s, now 395 ms (the screen suite waited over 20 s, with slow frames queued before the click). What cost was not the shadow pass (22 ms) but the tissue shader on every see-through layer: those keep the plain shader. The selection pass skips systems without a selected part. Laying depth first was tried and dropped (433 ms for no gain).
- **Sides are checked:** the source datasets name six parts for the wrong side (flexor pollicis brevis, middle pharyngeal constrictor, ascending lumbar vein, brachium of the superior colliculus, lateral temporomandibular ligament, one fibular vein). `atlas-pipeline/atlas3d_sides.mjs` puts them right and must follow every rebuild of the manifest; `test/atlas3d-sides.test.mjs` checks all 3,700 paired parts.
- **Frame cost:** a body that turns on a slower device, or is still loading, is drawn by `slimShaders` (each tissue's colour and light, no grain, relief, fibres or contact shadow). It starts after two or three slow frames and the full surface returns when the body stands still. Software renderer, 300 x 267: 233 ms a turning frame, 284 before, 204 on main; the one frame at rest about 457. No phone measured.
- **Shadow colour:** `dry: 1` in `tissue-core.mjs` (bone, tendon, cartilage, tooth) keeps shadows nearly neutral. The red bounce is for wet flesh only: it stained fascia and pelvis rust-brown.
- **Systems are checked:** the source files 28 muscles, the iliotibial tracts and the gums under skeleton, airway or ligament, nine liver segments under veins and the papillary muscles under muscles, so the "skeleton" hid the fibula behind bone-coloured muscle. `atlas3d_sides.mjs` refiles them in the manifest, `bp3d-map.json` holds the same list for a rebuild, and `splitGuests` hands their triangles to the right layer when a file loads (the model files are unchanged).
- **Colour by name (`kindOfPart`):** what a part is comes before the organ it is named after, else the rectal artery is painted as colon and the portal vein as liver. Lung vessels follow the blood they carry. Known limit: the reference body does not separate tendon from muscle, so long foot tendons are red.
- **The Atlas body too:** Z-Anatomy files the bowel under reproductive, the gallbladder under urinary and the eye under nervous, so the Digestive layer showed no bowel. Same script, same test. Phones load light files with other names: `guestsOf` finds what they hold for other layers, and the test opens every file of all three sets.

## Upside-down skeleton, framing and the eye (2026-12-26)

- **The Living CT skeleton stood upside down until 2026-12-26, on `main` too.** The dataset's bone masks are stored from the feet up, the combined volume from the head down, and `live3d.py` read both alike: pelvis at the ribs, ribs at the hips. Only `live-skeletal-10` was affected. It was mirrored in the shipped file about y = 0.839 m (the source masks are not kept) and `live3d.py` now flips the masks. Proof is the patient's own CT: at the new place the bones lie on bright bone (mean 169, a sharp peak), before 94, no better than chance. A test now checks both CT bodies stand head up.
- **The replaced file stays** (`live-skeletal-10.f0639c96`, `KEPT` in the data test): phones on an older version still ask for it. Removing it is the owner's call.
- **Framing:** `fitBox` fits the box as seen from the view; `fitDistance` (a ball round the box) is for single structures. The opening view, Reset and a change of body all go through `focusSource`, which measures the stage after the rows round it are painted. The old fixed distance cut the feet off.
- **Rows wrap:** regions five by five, tools in even rows (`--k`). On a phone on its side the body has the right side at full height (`orientation: landscape` and `max-height: 500px`).
- **The eye:** cornea, aqueous, lens and vitreous are clear in life. Drawn solid they made a white ball with a cataract. They start hidden with the membranes (Layers, Membranes; search still shows them). `za_merge.py` writes the same list.
- **Version tags:** a changed style sheet needs its own new tag in `index.html`. With the old one the phone pairs new code with stale styles; a test run did exactly that.
- **Frame cost after the fix (2026-12-26):** turning the Atlas body, software renderer 326 ms a frame against 303 on `main`; Mac graphics 8.8 against 5.2 ms (contact shadows and tissue light). No phone measured.
