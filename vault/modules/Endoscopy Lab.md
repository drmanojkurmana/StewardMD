# Endoscopy Lab

**Taking over? Read [[2026-12-18-endovision]] (`vault/handoff/`) first: what is not perfect, why, and what is next.**

**Shown in the app as EndoVision (owner, 2026-12-17).** The hub is EndoVision; the simulator inside it is EndoSim; the
clinical reporting module ([[Endoscopy Clinical Reporting]]) is EndoScribe. Code names, files, flags (`endolab`,
`smd_endolab`, `endoreport`) are unchanged.

An endoscopy simulator, in the spirit of the echo lab inside [[Kardia]] (EchoSuite Probe Lab, shown as "Echo Lab"), but
original in look and content. The trainee drives an endoscope through the upper gut (OGD) or the colon, takes the
standard photo set, then marks and grades what they see. The simulator combines a rendered route with clinical frames and generated teaching views.
The separate atlas offers 954 cropped HyperKvasir images for comparison and blind self-review. Since `edl2` the wall is a lit, wet 3D mesh in WebGL; the Canvas 2D drawing stays as the fallback.

- **Entry points:** Home tile `endolab` ("Endoscopy Lab", icon `gastroenterology`) · `ENDOLAB.open()`. Tool groups:
  Students section, Learn tab, Medicine branch, the gastro-hepatology specialty pack; search words such as endoscopy,
  colonoscopy, OGD, polyp, Forrest, oesophagitis.
- **Files:** `endolab-loader.js` (the only file at boot: stand-in `ENDOLAB`, flag, loads the rest on first open under
  `SMD_LOADER.during`), `endolab-model.js` (routes, steering, loops, sphincters, comfort, landmarks, cases, scoring;
  pure, node-testable), `endolab-render.js` (Canvas 2D endoscopic view: lumen rings, folds, rugae, vessels, residue,
  blood, retroflexion, lesions by class; also `drawOverlay` for the 3D view), `endolab-gl.js` (the 3D view, raw WebGL 1,
  no libraries), `endolab-gl-1.js` (the same view before `edl72`, for rollback), `endolab.js` (screens: hub, run, debrief, quick classify), `endolab.css`.
  All root files, so `scripts/build-www.sh` copies them with no change. Cache token `edl2` in the loader and index.html.
- **3D view (`endolab-gl.js`):** a tube mesh rebuilt every frame (about 6,400 vertices, about 3 ms in node) at fixed
  places along the route, placed with `ringCentre` and `ringRadius` so it lands where `project()` says (the tap test is
  unchanged). Shaped wall (oesophageal folds at low air, rugae that flatten with air, angulus, antral folds, pylorus,
  D2 folds, valves of Houston, haustra, triangular transverse, caecal pole), motion (peristalsis, aortic and left atrial
  pulsation, breathing, antral waves), two lights beside the lens with distance falloff and auto exposure, wet specular,
  red translucency, procedural vessels and pits, Z-line, lesions as wall decals, polyps and the papilla as shapes. The
  2D canvas sits on top (transparent) for bleeding, wash, bubbles, frame and marks, and still takes the taps.
- **3D flag:** `smd_endolab3d`, default **ON** where WebGL 1 with `OES_standard_derivatives` exists. `"0"` or
  `?endolab3d=0` turns it off; no WebGL or a lost context falls back to the 2D drawing.
- **Real look, video-matched (`edl4`, 2026-12-15):** tuned against five real oesophagus teaching videos (reference only,
  no frames shipped; owner's folder "Endo personal deidentified videos" is published material, so never ship its pixels),
  GastroHUN for the stomach and REAL-Colon for motion and glare. Steeper light falloff (dark receding lumen), warm white
  balance, faint wall rings, octagonal processor frame, red-out to even orange, NBI button (post-pass 540/415 nm mapping),
  stomach gain and lining, hole fill at the rim, and a hypopharynx with the larynx (epiglottis rim, glottis decal, pyriform
  pockets). Measure with `.claude-tmp/col.py`-style stats (L, contrast, hue, chroma, dark %) per region before changing.
- **Lens (`edl5`, 2026-12-15):** `st.lens` in the model (`lensStep`, real seconds): fog on entry that clears in about
  4 s (centre first, in patches), a wash leaves a wet film (about 2.5 s) and a drop that magnifies what is behind it and
  slides off (gone in under 9 s), wall contact smears the lens until a wash or time clears it, and a fast move blurs
  (`motionBlur`, about 1/50 s exposure, capped). Drawn in the camera pass (uniforms `uLens`, `uDrop`, `uMb`); the 2D
  layer draws milky veils and the drop rim only when the pass did not run (`opts.lens`). Drill stills have no lens.
  Measured on real video1 frames (sharpness relative to clear, after a light blur so grain does not count): fog 3%
  real vs 6% sim, after a flush 7% vs 25%, smear 15% vs 28%; fog keeps its warm colour (chroma 28.6 real, 27.8 sim).
- **Saliva (`edl6`, 2026-12-15):** `M.FOAM` (four patches of fine foam at 20 to 24 cm, as in real video just below
  the upper sphincter) is shaded as part of the 3D wall (`uFoamA`/`uFoamB`: two staggered layers of clear bubbles with
  bright rims and their own glints, a lighter film at a distance); `M.SALIVA` clusters of larger bubbles stay on the 2D
  layer, drift slowly and pop (each at its own sim time, and one by one under suction). `st.froth` and `st.bubbles` hold
  what is left; `salivaStep` takes suction within about 3.5 cm ahead (faster nearer) and thins with a wash. The old
  `clean.oesophagus` hide is gone. Matched to video5a: foam L +12 over the wall (real +9 to +13), contrast about twice
  the wall's, same chroma, hue a few degrees yellower. Drill stills have none.
- **Hand (`edl7`, 2026-12-15):** `st.hand` (`handStep`): the view lags the wheels by about 0.15 s and an idle hand
  drifts and trembles (sums of sines, seeded phase). Applied inside `lumenOffset` and `M.twist(st)` (torque plus hand
  roll), which `project`, `ringCentre`, the 2D layer and the 3D wall all read, so taps stay true; nothing outside the
  model reads `st.torque` for drawing any more (`lookDir` still uses the set torque). Off with reduced motion. Idle
  motion matched to the quietest third of REAL-Colon 001-011: pan median 0.025 frame widths/s (real quiet third 0.004
  to 0.067), roll median about 0.17 deg/s (real 0.1 to 0.5), never fully still.
- **Bleeding in 3D (`edl8`, 2026-12-15):** active bleeding is part of the lit wall, no longer a flat 2D jet on the
  overlay (the 2D fallback keeps `drawBleed`). Forrest Ia: a smooth lit tube of fresh blood off the base that lengthens
  with each beat and sheds drops (`bleed` in `endolab-gl.js`, zone 8). Ia and Ib: decal kind 7, a run of blood from the
  base to the dependent wall (6 o'clock) that pools and darkens; Ib adds a welling bead. `st.bleedFilm` (model): a wash
  clears the run, it creeps back over about 4 s. The gastric blood lake (kind 5 cls 1) is now a soft pool in the body
  (s 43 to 57), dark where deep, with a meniscus. Colours from HyperKvasir ulcerative colitis grade 3 blood (no real
  active bleeding footage was available): fresh L 42 / chroma 66 / hue 38 (real 40 to 52 / 57 to 75 / 37), pooled about
  L 12 / chroma 25 to 34 (real 14 to 17 / 28 to 35). Not checked against a real spurting vessel.
- **Throat (`edl9`, 2026-12-15):** the glottis decal (kind 4 cls 1) is a V with a fixed outer edge (the cords'
  attachments) and medial edges that part on the 4.5 s breath (`uTime`, same period as the wall's `breath`), ivory
  cords, a recessed vestibule, arytenoid mounds and a dark trachea with faint rings; edges anti-aliased with `fwidth`,
  no wet glints inside. Above 15.8 cm the wet specular is cut (`step(s,15.8)`): glare in the top third of the view at
  10.7 cm went from 14.5% to 1.7% (video2 hypopharynx: median 0.02%, p90 1.25%; the white cords count in this metric).
  Still simplified: no aryepiglottic folds or epiglottis tip over the glottis.
- **Retroflexion, pylorus, duodenum (`edl10`, 2026-12-15):** retroflexion now matches HyperKvasir and GastroHUN:
  the cardia near the top with a plain dark shaft entering it from the near edge, a few irregular fundal folds (no ring
  of spokes), exposure 3.2 in the real look (sim L 43 vs HyperKvasir retroflex 44), the wall textured round the view
  (the old cardia-centred angle left a seam). Gastric mucosa: no wet droplets and less fine wet relief (the antrum
  glittered), broad highlights kept. Duodenum: fine villous grain (`vn(p*60)`), D2 circular folds deeper (0.3) but off
  the nearest rings. Colour stays matched to GastroHUN (hue 45, chroma 36); HyperKvasir's processor is cooler (hue 35
  to 38, chroma 22 to 31). Known gap: the sim stomach has almost no glare (real median about 0.7% of the view), as
  before this change.
- **Disease look (`edl11`, 2026-12-15):** compared with HyperKvasir esophagitis-a, esophagitis-b-d and polyps.
  Erosions (decal kind 1) taper to points with ragged edges, whitish patchy slough and a soft pink-red margin (were
  red-outlined bars and a solid cream sheet); the LA drill still sits 1.5 cm above the breaks (was 2.1). Polyps: a
  gyriform pit and fine vessel pattern (`vessel(p*4.5)`), lobulation, thicker mucosa-covered Ip stalk, smoother relief
  (polyp glare 1.3 to 1.8%, inside the real range). Still orange because the colon wall is (item 9). Barrett's is not
  modelled, so not compared. UC Mayo drill from LIMUC stills: not built, because the drill engine renders every still
  from the model and has no image-still path (`drillQuestion` and `renderDrillQ`); needs a small image path first.
- **Colon, first pass (`edl12`, 2026-12-15, partial):** colour, contrast and dark lumen already matched HyperKvasir
  normal colon (sim L 43 / Lsd 15 / chroma 40 / hue 47 / dark 9%; HyperKvasir bbps 2-3: 40 / 14 / 37 / 44 / 12%;
  REAL-Colon frames are brighter and redder, L 53 / chroma 50, as they are mostly close-wall withdrawal; LIMUC Mayo 0 is
  a cooler processor, chroma 27 / hue 58). Changed in the real look: a finer, denser vessel tree; haustral folds 0.42
  deep and valves of Houston both kept off the nearest rings (they pulled the wall inside the view and the hole fill
  drew white radial streaks); no droplet or fine wet-film glitter on colonic mucosa, a coarser wet relief instead that
  gives a few crisp blob glints (sim glare p90 1.0% vs REAL-Colon 2.6%, median 0 vs 0.65%). Left to do: real colon is
  wetter (more glints) and its folds read as concentric rings with dark gaps behind (needs occlusion-like shading); the
  near rectal wall still shows radial streaks at the rim; the triangular transverse colon was not compared.
- **Stomach body by KID (`edl13`, 2026-12-15):** realism is scored with KID (ResNet-50 features, cubic kernel,
  unbiased MMD^2, 60 per side, 20 resamples, x1000, lower is closer), not a classifier (a classifier tells two real
  datasets apart 98% of the time). Stomach sim vs GastroHUN went 127 -> 68 (forward views only) and 65 with a
  quarter of the views retroflexed as in GastroHUN's station protocol; control HyperKvasir retroflex vs GastroHUN 33,
  so still about twice the control. Z-line sim vs HyperKvasir 59 -> 48 (control 80), mid oesophagus 67 unchanged
  (control 78). What moved it: the gastric tile keeps its full local detail at the calibrated colour (divided by its
  own blurred mip, the biggest gain), tortuous rugae over most of the wall with shaded valleys (valley depth goes to the
  shader in aMat.y on the upper GI route; colon residue now reads that channel only on colonic mucosa), a coarse wet
  relief so highlights are blobs (specular ignores the fine tile relief, so no sparkle), and two froth patches on the
  dependent body. Left: the stomach is still a tube with the dark antrum and pylorus in view; real views show a wide
  chamber, mucus strands and fluid.
- **Real look (`edl3`, flag `smd_endolab_real`, default ON; `"0"` or `?endolabreal=0` turns it off):** the squamous and
  gastric lining use real mucosa tiles in `assets/endolab/` (made from HyperKvasir Z-line photos, CC BY 4.0; tiles by the
  agy worker, then high-passed so only fine real detail repeats), a palisade tile above the Z-line and a real Z-line band
  unwrapped from one HyperKvasir frame. Large paler/pinker patches come from non-repeating noise. Lighting: red
  subsurface glow, gentler distance falloff, hue-keeping tone curve, wet glints and droplets; a camera pass (bloom,
  softness, grain) through a framebuffer; exposure lags about a third of a second. Geometry in real mode: uneven
  oesophageal folds, a front-to-back slit when collapsed, a closed sphincter rosette at 40 cm. Saliva bubbles sit on the
  wall. Credits: `assets/endolab/CREDITS.md`, `SOURCES.json`, and a line in the OGD debrief Reference list.
  `build-www.sh` copies `assets/endolab/`. Nothing moves on screen, so the tap test is unchanged.
- **Real photo (`edl6`, flag `smd_endolab_photos`, default ON; `"0"` hides it):** a Real photo button in the control row
  opens a sheet of genuine HyperKvasir photos (CC BY 4.0) of what the view shows: a visible finding first (LA grade, polyp),
  then retroflexion (cardia, rectum), then position (Z-line, pylorus, caecum). 52 photos `assets/endolab/ph-<key>-<n>.jpg`
  (520 px, about 57 KB each), listed in `SOURCES.json` "photos" and `CREDITS.md`; the debrief adds the reference when used.
- **Real-video colon (`edl16`, flag `smd_endolab_video`, default ON; `"off"` gives the drawn wall back):** `endolab-video.js`
  draws the colonoscopy from 320 frames of one real withdrawal (REAL-Colon 001-011, CC BY 4.0; `assets/endolab/rc-NNN.jpg`,
  `rc.json` with lumen centre, segment ranges and a `clear` mark per frame; made by `scripts/endolab-realcolon.py` plus a
  stool/jet/blur filter). Depth picks the frame through each segment's range, only clear frames are used, the frame is
  turned so its own lumen lies where the model's lumen is (so the coach and the picture agree), grows as you push and
  dissolves briefly into the next. It replaces only `drawTunnel` in `ENDOLAB_RENDER.draw` (`opts.base`); landmarks,
  polyps, taps and scoring are unchanged, and the 3D canvas is hidden while it shows.
- **Living colon wall (`edl60`):** the colon frames are now picked by `scripts/endolab-colon-path.py` (`measure`, then `ship`;
  it replaces the `ship` step of `endolab-realcolon.py`, do not run that one again). It reads every fifth source frame, drops
  jets, stool, red-out and blur, and keeps runs where the scope really travels: 263 frames, 217 moving steps
  (`rc-flow.json`), 46 cuts. Source frames 20905-21085 are kept out: they show a possible real polyp the case does not list.
  Polyps are raised out of the wall in the `endolab-live.js` shader (`lesion()`, one at a time, the nearest);
  `st.wallId` names it so `drawFindings` does not draw it again. Without WebGL the drawn polyps come back.
- **Cases open in the 3D models (`edl73`, 2026-12-23):** the owner could not find the new models, because Real view was on
  for every case (`edl60`) and hid them behind a button labelled "Frames". The button now says "Real view" and is remembered
  (`smd_endolab_view` = `"real"`). Without WebGL, and in the quiz and Earlier look, the real frames show. The kill switch
  for frames is still `smd_endolab_video` = `"off"`.
- **Throat, gullet and ulcers redone (`edl74`, 2026-12-23):** the space before the larynx is wide (`THROAT`), so the larynx
  fills the view. Ulcers wear the AI-made `lx-f-<class>-bulb-04.jpg` pictures, fetched when one comes into view (`uSkin`,
  `uT4`); the crater follows their outline (`ULCER_EDGE`), Ia and Ib fade between the clean and the bleeding picture with
  `st.bleedFilm`, and the picture is turned so blood runs to the dependent side. Until a picture loads the drawn base shows.
  Helium blind score, realism: old 3.7, new 4.8, photos 9.4. Weakest: gullet with little air (3), no epiglottis.
- **Epiglottis and low-air oesophagus (`edl75`, 2026-12-24):** `buildEpiglottis` is a closed leaf on the front wall at 12.5 cm,
  seen as an arch until the tip passes it; the model has no contact with it. With little air the oesophagus closes in unequal
  folds with creases (`cre` in `wallAt`), and `hug` in the shader fills the light where the wall lies against the lens.
- **Real-video OGD and real lesions (`edl17`):** the diagnostic OGD case draws the oesophagus, Z-line and gastric body
  from 239 HyperKvasir labelled-video frames (`og-NNN.jpg`, `og.json`, frames top-down; `scripts/endolab-realogd.py`;
  dark frames marked unclear). D2 (og-239..272, `scripts/endolab-realogd-d2.py`) is real too. The pharynx and UOS
  (og-273..296, segments `pharynx` 0-16 cm and `uos` 16-19 cm) are zoom crops of ONE AI Gemini hypopharynx image
  (`scripts/endolab-pharynx-frames.py`, CC BY-SA 3.0 via its Wikimedia reference; no free real pharynx footage
  exists, 2026-12-16): a 3D epiglottis was tried and looked like a cartoon disc. edl56: the shut slit below the larynx
  is warped open frame by frame with og-000 showing through, so the trainee sees the oesophageal opening and passes into
  the real oesophagus; frames flagged `up` move with the tip but never turn to match the lumen. Antrum, pylorus, bulb
  (og-297..332) and retroflexion (og-333..372, segment `retro`) are cut from HyperKvasir labelled VIDEOS
  (`scripts/endolab-pylorus-retro-frames.py`, 2026-12-18, edl55; only og-301..311 are a zoom of one pylorus still). In
  retroflexion the twist picks the frame (`retroIdx`), so the wall turns round the shaft. The bulb clip (`89893d3f`,
  14.0-20.4 s) is only labelled "pylorus"; the owner confirmed on 2026-12-18 that it shows the bulb, and that the
  throat opening is right. The videos are on the SSD at
  `stewardmd/hyperkvasir-videos/labeled-videos`. Every OGD segment now has real frames; only the throat is AI-made.
  Simulator testing: the app runs its downloaded OTA, not the installed files; turn `native-ota.js` off in the test copy
  and raise CFBundleVersion, or you are looking at the published version.
  Living wall (edl57, `endolab-live.js`, WebGL, flag `smd_endolab_live` = "0" off): the OGD frames are drawn as a wall
  that moves instead of photos that cross-fade. `scripts/endolab-flow.py` measures the motion between neighbours and
  drops frames where the endoscopist went backwards (`og-flow.json`; **run it again after any change to the frames**).
  Steering swings the lumen, air opens and suction shuts it, the wall breathes, pulses and squeezes. Frames are preloaded
  by depth, not list order (clips are not in list order), and the last picture is held while one loads: otherwise the
  drawn 3D wall flashed for a moment at 18 cm. The colon and the lesion clips still use the older 2D path.
  Water jet (edl58, `endolab-water.js`, WebGL, flag `smd_endolab_water` = "0" off): one layer for both the 3D and the
  real view. It bends the picture behind it and draws the jet, splash, spray, run-off to 6 o'clock, pool and lens drops;
  `flow()` holds the timings, suction drains it faster. It replaces the lens drop and most of the wet blur of the older
  camera pass. Without WebGL a plain tapering jet is drawn.
  A "Real view" switch in the scope controls (edl54) flips `smd_endolab_video` so trainees can compare the real frames
  with the 3D view at any depth; off = 3D everywhere, remembered. Lesion cases (oesophagitis, ulcer) stay drawn:
  real erosion patches looked pasted on and were dropped at review. Polyps over real colon frames use 5 real
  HyperKvasir patches (`decal-polyp-N.png`, `decals.json`, colour-matched within 25 %); IIb has no patch and stays
  drawn. Real caecal landmarks: `ao`/`icv` points on rc.json frames; a photo counts when the real one is central.
- **Flag + default:** `smd_endolab`, default **ON**. Kill switch `localStorage.smd_endolab = "0"` or `?endolab=0`;
  `?endolab=1` forces it on. The Home tile, the ACT handler and the loader read the same rule.
- **Data:** localStorage `smd_endolab_v1` = `{ mode: "coached" | "exam", best: { caseId: percent, drill: n } }`. No
  patient data, nothing sent anywhere.
- **Cases (v1):** diagnostic OGD photo set (9 landmarks incl. cardia in retroflexion); reflux oesophagitis (Los Angeles
  A to D); melaena with a peptic ulcer (Forrest Ia to III, blood lake, wash and suction); screening colonoscopy (caecal
  intubation, loops, position change and abdominal pressure, 6 minute withdrawal, Boston bowel preparation scale);
  polyp hunt (3 to 4 polyps, Paris type and size band, some behind folds). Each run draws a new patient from a seed.
- **Quick classify:** 10 stills across Forrest, Los Angeles and Paris, with the look and the plan after each answer.
- **Model in short:** the lumen sits at `rotate(bend(s), -twist) - tip`. Push advances only when the tip points down the
  lumen; a sphincter needs it centred. Pushing into the wall gives a red-out and costs comfort. Sigmoid and transverse
  colon take a share of each push as loop; pull back with a clockwise twist to reduce it, and pressure or the right
  patient position eases the flexures. Sim time runs 4 times real time, so a 6 minute withdrawal takes 90 seconds.
  `project()` is shared by the renderer and the tap test, so what is drawn is what can be tapped.
- **Scoring:** reach, photo set, detection, classification (Paris 70% class, 30% size band), technique (wall time,
  loop size, missed taps; scaled by distance covered), clear viewing sectors during withdrawal (elapsed time is descriptive only), Boston scores.
- **Content status:** `REVIEW = "ai_drafted"`. Overlay carries the small draft mark. Each case and scheme lists its
  references (Forrest 1974, Gralnek ESGE 2021, Lundell 1999, Paris 2003, Ferlitsch ESGE 2024, Lai 2009, Kaminski ESGE
  2017, Rey and Lambert 2001, Bisschops ESGE 2016). Needs a gastroenterologist's review before the mark comes off.
- **Tests:** `test/endolab.test.mjs` (autopilot reaches every target, wall, sphincter, loop, every landmark and finding
  reachable and tappable, scoring, schemes, render smoke against a stand-in 2D context, 3D mesh soundness, 3D wall on
  the tap test's screen places, inward normals, near ring covers the view, 3D flag and fallback, ES5 and text rules,
  wiring). Frames were checked by rendering with headless-gl.
- **Not yet:** device check on a phone (3D frame rate on older Android), haptics, sound, biopsy and free-navigation therapeutic procedures, Barrett's
  (Prague), varices, a lower GI bleed case, real lesion photos on the 3D wall.
- **Throat look-round (`edl62`, 2026-12-18):** a case opens on the larynx with the opening low in the view. At 8 to 10 cm
  the tip can look into each pyriform fossa (`st.fossa`, coached, not scored). The slit stays shut until the sphincter
  (16 cm), gapes briefly with a swallow every 7 s (`life().gape`, off with reduced motion), and the oesophagus behind it
  is mirrored past its edges instead of streaked. Still ONE AI image (frames 896 px). "Left" and "right" are sides of the
  view. No real throat footage is licensed: the clips the owner sent (YouTube pmIHVawWdlU, Instagram DTVFDbtk3vq) show no
  open licence and were looked at for reference only.
- **Upper oesophagus centred (`edl62`, 2026-12-18):** the first frames (og-000 to og-020, about 19 to 23 cm) were cut so far
  right in the source video that the lumen sat left of centre. `scripts/endolab-oes-recrop.py` cuts them again from the same
  video with the lumen near the middle. Run it, then `endolab-pharynx-frames.py`, then `endolab-flow.py`.
- **EndoVision dark mode and organ cut-outs (`edl70-and2`, PR 3144, 2026-12-18):** `endovision.css` (Classic Sapphire)
  was light only and `endolab.css` made the hub titles white, so on the light page "EndoVision" and "EndoSim" vanished.
  Now every hard-coded light colour in `endovision.css` is a token (`--fill`, `--lesson`, `--icon`, `--ring`, `--okline`,
  `--val-bg`, `--total`, `--art-shadow`...) and `body.dark .ev-classic` sets them from the app's dark palette (#0b1622 page,
  #12202f cards). The Upper GI and Colonoscopy tiles use `assets/endolab/ev-stomach.webp` and `ev-colon.webp`: transparent
  cut-outs of the module's own sprite (no `mix-blend-mode: screen`, which hid the colon on white). Icons are Material
  Symbols (`icon()`), not ▶ ✓ ›. Check: `test/run-endovision-ui.mjs` (workflow `endovision-ui.yml`, phone + iPad, light +
  dark, contrast, pictures, overflow; before pictures from main printed into the log).

## 3D models rebuilt (`edl72`, 2026-12-22)

Owner asked for an audit of the 3D models (average 4.5/10), then for the best they can be. `endolab-gl.js` was rewritten; the
engine from before is `endolab-gl-1.js` (`ENDOLAB_GL1`). **Rollback:** `localStorage.smd_endolab_models = "0"`; "Earlier look"
and `smd_endolab_real = "0"` use it too. Git tag `recovery/endolab-pre-models3d`. Remove the old file once the owner approves.

- **No model files.** Every shape is built in code, because the wall moves (breathing, air, peristalsis) and lesions move with it.
- **Growths (`growth()`, `shape()`):** polyps (all seven Paris types), ulcers, the papilla and the ileocaecal valve are each ONE
  surface that starts on the wall, wears the wall's colour and normal at its rim, and rises or sinks from there. The wall behind is
  cut away. Shapes are built once per lesion and cached. A new lesion type needs a profile, not new drawing code.
- **Same polyp in both views:** over real video, `view.overlay()` draws only the growth on clear glass, lit to match the frame
  (`matchLight`, `toneAt`), and `endolab-live.js` adds its contact shadow. If it cannot draw, the painted polyp returns.
- **Colour is measured:** one colour per region fitted to real frames by `scripts/endolab-tissue-fit.py`. Change `TISSUE` from that
  script, not by eye.
- **Real tissue on every wall:** `wall-colon`, `wall-gastric`, `wall-squamous`, `wall-duodenum` (.jpg) are surface detail quilted from the
  credited HyperKvasir pictures by `scripts/endolab-wall-tiles.py`, used at two scales. The first version had drawn detail only, and a
  blind review scored it below the old view for realism ("plastic, no vessels"). Do not go back to drawn mucosa.
- **Light:** worked out for a fisheye lens (`WIDE`), falling off steeply, with a real exposure meter (`exposure()`): it meters the
  scene, holds the mean brightness of real frames of that region (`aim()`), and guards the highlights.
- **Wet glints and creases** come from two pattern tiles made in code at start (`makeTiles`, about 35 ms on the owner's Mac).
- **Larynx:** a plate across the pharynx (`buildLarynx`). Its outer edge is the wall's own ring and its inner edge the ring of the
  tube behind it. Keep both, or a black gap opens as the scope comes near.
- **Checks:** `test/endolab.test.mjs` (hidden steps in the wall, rims on the wall, distinct Paris outlines, `smoothstep` edges in order,
  rollback) and `node test/run-endolab-models.mjs <folder> [old]` for the real screens.
- **Los Angeles C** was drawn as separate streaks (that is grade B) in both the 3D and 2D views. It is now joined across folds, and a
  test holds all four grades to the definition.
- **Not done:** no phone test (speed, heat, older Android), no gastroenterologist's review. The draft mark stays.

## Therapy lab (edl66)

Open Therapy lab from the hub with WebGL enabled. Set `smd_endolab_therapy` to `0` to hide it.
The three synthetic ascending-colon exercises allow drag steering, insertion, withdrawal and roll near the lesion. The controls use arbitrary model coordinates.
The non-lifting case blocks resection. In the recurrent bleeding case the second point appears on reinspection.
The two closure targets, net position and specimen label are exercise checks. They cannot assess procedural competence.
The virtual pedal applies a fictional cumulative heat model. Hold to activate and release to pause. The contact check uses model coordinates and the visibility guard checks projection into the field. It does not detect every occlusion.
Division gradually narrows the tissue, exposes the bed and releases a separate specimen mesh. These effects have no validated relationship to generator settings, tissue depth, thermal spread or clinical timing. The model omits delayed complications and patient management.
Clinical review is pending. Reference [ESGE 2024](https://doi.org/10.1055/a-2304-3219).

### edl67 therapeutic contact

The ascending colon, transverse colon, sigmoid and rectum each have a different approach angle, fold contour and simulated stiffness. Each supports the three scenario branches. Specimen labels follow the selected site.

A 33 by 33 spring grid responds to the needle, 24 snare points or two clip jaws. Positive tool lift releases contact. Pressing below -1 blocks the action. The needle and open loop sample the same raised surface as the lesion. The wall material combines generated texture with filtered REAL-Colon detail. See assets/endolab/CREDITS.md.

The stiffness, displacement and pressure limits are illustrative. They have no calibrated relationship to force, tissue injury or generator settings.

### edl68 wire and division

The therapy lab uses a tapered wire with a pointed distal bend and a stepped sheath. Capture checks the same 96 segments that form the visible loop. The deformation grid samples every fourth point. The separate positioning drill retains its original ellipse.

The grid stiffens under compression and distributes load differently along and across the lumen. During division the specimen underside follows the contracting wire. The exposed bed has a raised irregular edge. These are visual approximations. The model does not predict tissue failure or measure force.

### edl69 reference study

The ascending and transverse examples show simulated dye after lift. The sigmoid and rectal examples retain their original colors. This split provides visual variety only. It does not indicate when to use dye.

We sampled 1,002 HyperKvasir dyed lifted polyp images and 989 dyed resection margin images. In a central crop, pixels with blue above 70, blue more than 16 above red and green more than 4 above red had median RGB values of (89,134,139) and (89,132,136). These rough color estimates can include unrelated pixels. They inform the procedural palette. The bed pattern uses local mesh coordinates so it follows the tissue.

Eight local clips sampled at three frames per second showed wide variation in exposure and bright highlights. We kept highlights localized. No footage, filenames or extracted frames ship with this change.

### edl70 scope motion and lift

We sampled eight local videos at 15 fps in grayscale at 192 by 144 pixels. Phase correlation estimated horizontal and vertical shifts in three overlapping 96 px windows. We kept nonzero median shifts where at least two windows were within two pixels of the median. Across 2,655 accepted pairs, median apparent speed was 0.175 frame widths per second and the 95th percentile was 0.644. Long clips contribute more pairs. Tissue motion, lighting changes and camera motion all affect these estimates.

Therapy pan uses the upper percentile as a near-center speed limit. Depth and roll have separate illustrative limits. Reduced motion bypasses easing. Starting an intervention stops pending camera travel.

The grid retains a decaying record of deformation to approximate delayed recovery. A successful lift expands from the chosen point, then partially subsides as the specimen separates. Nonlifting cases bypass the cushion. The bed uses local luminance detail from the existing credited mucosal texture. The motion study cannot establish tissue stiffness, force or timing for clinical use. No source video is bundled.

### edl71 flow, contact and contour references

The simulated vessel feeds 16 linked flow cells. Blood travels toward a pool whose footprint varies with the local contour. Clearing removes most pooled blood while the vessel continues to feed the stream. After a successful clip, the remaining film drains. A second source can open during review. Reduced motion uses still views. Volume, rate, pulse and direction are illustrative.

Clip tips sample the bed height. A tip near the segment occupied by a prior clip stops above it and blocks deployment. This check covers tip contact only. The shaft and tissue do not have a full collision solver. During division the tissue bridge narrows unevenly around the loop. The final underside follows the same mesh into release.

The four lumen outlines use 16 radial brightness samples per image. The first uses a cropped frame from a locally authorized endoscopy clip. The others use the credited REAL-Colon frames rc-147, rc-189 and rc-154 from video 001-011. Each ray ends at a mean RGB intensity above 105 or the sampling limit. The renderer normalizes, bounds and smooths radial variation before blending it into a fold. Assignments to simulated sites are illustrative. The images provide no metric depth, confirmed segment correspondence or patient-specific 3D reconstruction. No personal source images ship in the app.

## Throat, retroflexion and stomach against real frames (`edl76`, 2026-12-25)

Compared side by side with the HyperKvasir frames already in the atlas (retroflex stomach, pylorus, Z-line, caecum).

- **Sculpted throat:** `assets/endolab/throat.bin` (190 KB, made by `tools/endolab-throat.py` from the Otós larynx) replaces the painted
  plate and the epiglottis from about 9.8 to 14 cm. The larynx is pushed forward as the tip slides behind it, the slit is the wall's own
  ring at `PLATE + 0.6`, and slipping through it gives a short red-out (`veil`). A throat frame costs about a fifth of the plate's.
  Off: localStorage `smd_endolab_throat` = `"0"`. Until the file has loaded, or if it fails, the plate is drawn.
- **Retroflexion (`retroField`):** folds gathered at the cardia that run out, fork and wander, a lip round the shaft, a black shaft.
  Worked out once per shaft size and air, then only placed each frame.
- **Gastric body:** nine rugae with sharp creases (`ruga`), bent by slow waves; the lesser curve stays smooth.
- **Antrum, pylorus, caecum:** detail and wet film are laid on from the front where the wall faces the lens, so they no longer streak
  into rays; the bulb beyond the pylorus is dark; the taeniae on the caecal pole are low, curved bands.
- **Not done:** a real phone, a gastroenterologist's review. The draft mark stays.
