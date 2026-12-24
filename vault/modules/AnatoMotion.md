# AnatoMotion

Muscles in real 3D motion. Tap a muscle: it contracts, its bones move, the origin glows red and the insertion
blue, effort bars show who does the work, nerve roots light on a C3 to T1 strip, and a flat Card and a
6-question Test me sit under the 3D stage. Upper limb first (50 muscles, 49 in 3D); then lower limb, back
and trunk, head and neck (owner's plan, 2026-12-18: 1C 2D 3A 4abcd 5AB).

- **Entry points:** Home tile `anatomotion` (Learn tab; `home.js` act + `HOME_TOOLS`) · RadioAnatome catalog card
  "AnatoMotion" (`atlas.js` `anatoMotionCard`, class `.atlas-am-card`, never `.atlas-3d-card`: other tests treat that class as the 3D Anatomy card and expect it gone when 3D Anatomy is off) · `ANATOMOTION.open({from, muscle})`, `ANATOMOTION.openMuscle(id)`
- **Files:** `anatomotion-loader.js` (only thing loaded at boot; stub `window.ANATOMOTION`), `anatomotion.mjs`
  (whole module: data load, three.js scene, rig, UI), `anatomotion.css`, `anatomotion/upper-limb.json` (manifest),
  `anatomotion/upper-limb.<sha8>.bin.gz` (geometry pack, about 6 MB), `anatomotion/muscles.json` (facts),
  `vendor/three/` (three.js r170 + the addons it uses, MIT)
- **Pipeline (dev only):** `atlas-pipeline/anatomotion_build.py --write` (BodyParts3D meshes from `$SOMA`, Z-Anatomy
  latissimus from `$DAG`; rig joints measured from the bones, 4-influence skin weights, attachment glow bands) and
  `atlas-pipeline/anatomotion_facts.py` (facts from `/mnt/project-files/kinetiq/upper-limb.json`)
- **Flag:** `smd_anatomotion` (default ON; localStorage `0` or `?anatomotion=0` hides the tile, the card and the module)
- **Tests:** `test/anatomotion.test.mjs` (pack checksum and slices, facts, rig directions, prime movers shorten,
  Test me, wiring) · `test/run-anatomotion-ui.mjs` in `.github/workflows/anatomotion-ui.yml` (headless Chrome with
  SwiftShader WebGL, phone + iPad, light + dark, before/after shots as an artifact)
- **Status:** facts reviewed and signed off by Dr Manoj Kumar Kurmana 2026-12-19 (v3, 169 entries, 145 corrections; root values follow Chaurasia, alternates in Notes; buccinator and longissimus cervicis facts only, no 3D model yet; About shows numbered References).

## Gotchas
- **Dark and light viewer (am15, owner 2026-12-24).** The sun / moon button (`smd_am_bg`, default dark) sets the whole
  viewer: 3D stage, its buttons and labels, the sheet, muscle list, info sheet and the phone status bar (`applyMode`,
  root class `am-m-dark` / `am-m-light`, tokens `--st-*` and `--am-*`). The module home follows the app's theme. 3D look per mode is one table,
  `LOOKS`: nearby muscles have a `face` and `edge` strength (more on light, which washes see-through colour out) and open to
  `win` over the chosen muscle through a small mask (`drawMask`). The lamps turn with the camera.
- **No `backdrop-filter` in `anatomotion.css`.** `fastup-blur.js` (Android, low memory, iOS Reduce Transparency) replaces
  it with a solid colour set `!important` from the base rule, so a plain `.light .x { background }` override lost: white
  buttons with white icons on dark, black labels with black text on light. The UI test repeats its checks with that pass on.
- **Sign-in is the app's one sign-in (2026-12-19, [[One Sign-In]]).** The 3D load waits for the restored session,
  renews a refused one once, and a real sign-out raises the app sheet (then reloads the 3D). Pack bytes come through
  `CapacitorWebFetch`, never the CapacitorHttp bridge (it returns text and corrupts binary).
- **The 3D pack is server only (owner 2026-12-18, 2B: "loads from server only on app so no one can steal it").** Not in
  git (`.gitignore` `anatomotion/*.bin.gz`), not in the OTA bundle (`build-www.sh` copies a local pack only when
  `SMD_REMOTE_MEDIA` is not 1). It lives on R2 at `prep-bank/app/anatomotion/` and the app reads it signed in through
  `/api/prep/bank/app/anatomotion/<pack>` with prep-bank-client.js headers (loaded on demand), then keeps it in the Cache
  API `smd-anatomotion-v1`. Upload a new pack: put it on a branch, run Actions > "App media upload" on that branch with
  `only = anatomotion`, then `git rm --cached` it before merging (squash). Tests and CI get it with
  `node tools/fetch-anatomotion-pack.mjs` (tool token, sha256 checked against the manifest).
- **Pack file names carry the sha.** A rebuild writes a new `upper-limb.<sha8>.bin.gz`; delete the old one only if no
  shipped build named it.
- **Skin buffer stride is 8 bytes per vertex** (4 segment ids, 4 weights). A chain shorter than 4 segments must be
  padded, or every vertex after the first reads the wrong bytes (bug found 2026-12-18 in 15 girdle and hand muscles;
  the test now checks every muscle).
- **Frame:** metres, +x = patient LEFT (the right arm is at negative x), +y up, +z anterior.
- **Drawn nerves (stage 5).** BodyParts3D has no limb nerves, so each pack carries Z-Anatomy nerves (the app's own
  atlas/3d za-* chunks, shifted onto BodyParts3D like the Z-Anatomy muscles, `ZA_OFFSET` or `ZA_REF`) as `nerves`:
  `{key, label, match, parent}` + mesh + skin (skinned by distance over `NERVE_CHAIN`, like the arteries). Limb files
  define `NERVES`. The app lights every nerve whose `match` (case-insensitive) hits the muscle's motor nerve text
  (clauses saying sensory/sensation are dropped) plus its `parent` chain back to the plexus; the rest show faint.
  19 upper, 12 lower, 4 trunk, 5 head nerves; 132 of 167 muscles light a nerve. No model: phrenic, ansa cervicalis,
  dorsal rami, inferior gluteal, nerve to obturator internus, direct spinal branches: those keep name + roots and
  the panel says no 3D model yet (`.am-nodraw`).
- **Palmaris brevis** has no mesh in either source: card only, no tap questions.
- **Shortening is checked origin-to-insertion in a straight line**, so wrap-around muscles (serratus round the chest)
  and group muscles (interossei) can read as not shortening; the test allows a few.
- **Never invent labels:** bone labels come from the mesh names in the manifest; muscle names and facts only from the dataset.

## Lower limb (2026-12-19, stage 2)
- Owner answer 5ABC: whole body in stages. Lower limb = 50 muscles (buttock, front of hip, thigh, leg, foot), its own
  pack `anatomotion/lower-limb.<sha8>.bin.gz` (~4 MB, server only like the arm) and manifest `lower-limb.json`.
- Pipeline: `anatomotion_build.py` is shared; limb specifics live in `anatomotion_limb_upper.py` / `anatomotion_limb_lower.py`
  (run with `LIMB=lower`). The upper limb rebuilds byte for byte the same pack (6ffe868a). Facts: the lower dataset is
  `anatomotion_lower_data.py` -> /mnt/project-files/kinetiq/lower-limb.json; `anatomotion_facts.py` merges both into
  `muscles.json` (version 2: `limbs`, each muscle has `limb`, regions carry `limb`, roots strip per limb: C3-T1 / L1-S3).
- Rig: pelvis, femur, leg (tibia, fibula, patella), foot, big toe (2), toes 2 to 5 (one segment). Joints hip (flex, abd,
  lrot), knee (flex, lrot), ankle (df), subtalar (inv), mtp1, ip1, mtp. 16 leg movements in `MOVES` (anatomotion.mjs).
- Via points: quadriceps over the trochlea (femur), FHL and FDL under the metatarsal heads; gastrocnemius mesh includes
  the calcaneal tendon (FJ1405). Without them a straight O-I line lengthens when it should shorten.
- App: one engine; opening a muscle of the other limb tears the scene down (`teardown`) and builds that limb's pack.
  `PACKS[limb]`, `useLimb()`, `limbOf(id)`. Home shows two hero cards; last muscle remembered per limb.

## Back and trunk (2026-12-19, stage 3)
- 24 muscles in 4 regions: abdominal wall (rectus, obliques, transversus, pyramidalis, quadratus lumborum), chest wall and
  breathing (diaphragm, three intercostal layers, transversus thoracis, levatores costarum, serratus posterior sup/inf),
  deep back (iliocostalis lumborum+thoracis, longissimus thoracis, spinalis, semispinalis thoracis, multifidus, rotatores,
  interspinales, intertransversarii), pelvic floor (levator ani, coccygeus). Neck parts of erector spinae go with stage 4.
- Pack `trunk.<sha8>.bin.gz` (~5 MB, server only), manifest `trunk.json`, `LIMB=trunk` with `anatomotion_limb_trunk.py`.
  Facts: `anatomotion_trunk_data.py` -> /mnt/project-files/kinetiq/trunk.json, merged by `anatomotion_facts.py`.
- Rig (44 segments): pelvis; one segment per vertebra L5 to T1 (flex, lat, rot on the disc below); each rib on its own
  vertebra (`rr<n>`, `lr<n>` elev; axis blends pump handle to bucket handle down the cage); sternum on T4 (elev); `dome`
  = central tendon on T10, turned about an axis 1.15 m behind it so 1 degree moves it about 2 cm down.
- Core additions in `anatomotion_build.py` (upper and lower packs unchanged, same hashes): `W:` keep a whole unpaired
  mesh, `D:` use the lighter DAG mesh (external oblique), bones with `hide` (central tendon marker: not drawn, not
  tappable), `ATTACH` per limb for a truer line of pull (obliques, one intercostal fibre in the 6th space), and O-I from
  the mesh's own long axis when both ends sit on the same bones (pyramidalis, short spinal muscles).
- Roots strip: limb `window: true` shows only the stretch around the muscle's roots; more than 8 levels reads "T1 to L5".
- Bracing and the pelvic floor move no joint, so those muscles only glow and bulge (excluded from the shortening test).

## Head and neck (2026-12-19, stage 4)
- 45 entries in 5 regions (43 with a 3D model, buccinator and longissimus cervicis facts only): front and side of the neck (sternocleidomastoid, 3 scalenes, longus colli and capitis,
  platysma), hyoid (4 suprahyoid, 4 infrahyoid), back of the neck (splenius x2, semispinalis capitis and
  cervicis, longissimus capitis, iliocostalis cervicis, 4 suboccipital), chewing (masseter, temporalis, both pterygoids),
  face (14: frontal belly, orbicularis oculi and oris, corrugator, procerus, nasalis, the lip and mouth-corner muscles,
  mentalis). Pack `head-neck.<sha8>.bin.gz` (~4.6 MB, server only), `LIMB=head` with `anatomotion_limb_head.py`, facts
  `anatomotion_head_data.py` -> /mnt/project-files/kinetiq/head-neck.json. Muscles are Z-Anatomy apart from semispinalis
  capitis and the two posterior recti (BodyParts3D); bones, teeth and arteries BodyParts3D.
- Rig (20 segments): base (T1, T2, manubrium, clavicles, scapula), right 1st and 2nd ribs, C7 to C3 and the axis
  (flex, lat, rot), atlas (`aa.rot` on the dens), skull (`ao.flex`, `ao.lat`), mandible (`tmj.open` about an axis near the
  mandibular foramina so the condyles glide forward; `tmj_p.prot` slide; `tmj_s.side` about the left condyle), hyoid and
  larynx (slides), and six hidden face markers (mouth corner, upper lip, lower lip, chin, eyebrow, root of the nose).
  `slide(c, d)` in the limb file makes a joint that moves a point along a direction (1 degree is about 1 cm).
- Cranial nerve muscles keep an empty root string; the strip then shows the cranial nerve note.
- Closing the eyes, pursing the lips and flaring the nostrils move no bone: glow and bulge only (not in the shortening test).

## Palmaris brevis (2026-12-19)
- Owner asked to fix the one muscle without a model. Neither BodyParts3D nor Z-Anatomy has it, so `GEN['palmaris_brevis']`
  in `anatomotion_limb_upper.py` models a thin sheet (about 1 mm, 1.5 mm above the hypothenar muscles) from the ulnar edge
  of the Z-Anatomy palmar aponeurosis across the proximal 45% of the hypothenar eminence to the ulnar border, in the hand's
  own frame (proximal, palmar, ulnar from the metacarpals). Core: `GEN:<name>` in a muscle's mesh list. The info sheet says
  it is modelled. Upper limb pack is now `upper-limb.c8707bba.bin.gz`.

## Phase 1 + 2 gap build (2026-12-25, owner ticked, UI same)
- Home contents chips: Muscles / Bones first / Basics / Progress. Search covers all 169 muscles (name, nerve,
  roots, region, actions, attachments) plus every bone and drawn nerve from the four manifests (loaded lazily;
  geometry packs stay server only), with Related (same nerve or region). Bone rows expand to attaching muscles
  (origin/insertion from manifest glow lists) and deep-link into the viewer. Learn shows Bone > Muscle >
  Function > Motion.
- Playback: Move scrub (existing) plus frame-step, Reverse and 0.25/0.5/1/2x speed (`S.speed`, `S.dir` in the loop).
- Toggles in the existing chip style: Ghost start (wireframe bones + origin-insertion line at the start pose),
  Synergists (off hides role 0.5 helpers and their effort bars), Simple shape (fan/block/cone from origin,
  insertion and thickness, arrow = line of pull), Surface (translucent shell + palpable landmark points at the
  nearest bone point, panel says approximate). Overlays live in `ghostG`/`shapeG`/`surfaceG`, removed on teardown.
- Anatomy basics chapter: planes, movement words, joint types, muscle classification, nerves and roots.
  Standard definitions from the references already in About; no muscle facts changed.
- Progress on this phone only (`smd_am_progress`): studied count, Test me scores, weak muscles, day streak.
- Card: single-page plate per muscle or region (Card facts + 3D snapshot) as PNG or hand-built one-page PDF;
  export PNG/GIF/MP4 with loops, labels on/off and full/centre crop at the current speed. GIF is a bundled
  3-3-2 palette encoder; MP4 uses MediaRecorder where the phone supports it, WebM fallback is named plainly,
  otherwise a plain message. **Export watermark OFF by default (`EXPORT_WATERMARK`), owner decision pending.**
- Loader token am16 (index.html matches). Phase 3 (real-body photos, face/hand sets) NOT built.

## Phase 3 render route (2026-12-25, owner: CC0 MakeHuman body + hands, same PR)

- Body surface toggle in Learn: CC0 MakeHuman core base mesh + default rig/weights only (provenance and
  hashes in `anatomotion/surface-provenance.md`, attribution in About). No photo dataset, stock, SMPL/MANO,
  Z-Anatomy skin or competitor assets. Builder `atlas-pipeline/anatomotion_surface_build.py` poses the mesh
  anatomical (palm forward), aggregates weights onto the existing segment rig per limb, records MakeHuman
  joint centres so fingers curl about their own joints.
- Pack: manifest `anatomotion/surface.json` in git (4 limb subsets, ~166 KB gz total), geometry
  `surface.fb8a556c.bin.gz` server-only R2 + signed-in bank + Cache API like every pack, nothing in OTA.
  **Owner upload step before it goes live:** pack file into `anatomotion/`, `npm run build:www`,
  `node tools/upload-app-media.mjs --yes --only anatomotion`, `--check`. Until then the toggle says plainly
  it is not available yet; CI fetch skips the surface pack with a log line.
- Skin opaque, chosen muscle ghosted over it, bones hidden; same movements/playback scrub/reverse/speed/
  ghost. Grip chips in upper limb: Fist, Hook grip, Power grip, Precision grip, Opposition, Spread fingers
  (hook/power/precision are new authored movements; no facts or roles changed).
- Face micro-motion NOT built (own shoot later, owner decision); facial markers unchanged.
- QA: local software renders of rest arm/leg/trunk/head and fist/hook/power/precision/opposition/spread
  inspected; fingers and thumb opposition read correctly after the joint-centre fix. Proportions differ a
  little from BodyParts3D (shorter arm), stated in provenance. Phone/iPad proof comes from the PR UI
  workflow once the pack is uploaded.
