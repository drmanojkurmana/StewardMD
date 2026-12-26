# StewardMD 3D onboarding (prototype)

Status: preview for the owner, 2026-12-25. NOT wired into the app, not merged, not shipped. The live onboarding is still
`onboard-v2.js`; sign-up, "Continue with free" and the paywall-last order live there and are untouched. ResearchMD is untouched.

`StewardMD-3D.html` is one offline file (three.js, font and logo inside, no network). It replaces the first version, which
was one round tower with a floor per role. Owner rule: no single big building.

Flow: a capsule with a small place inside (clear half, amber half printed with the StewardMD mark; a tap opens it), role, specialty, toolkit, order, save and restore,
plus "See where every tool lives".

## Every tool has a working example
`src/tries.js` holds 52 one-screen examples and `src/try.js` runs them: a situation, something to do, a real result, its source, a
"Show me" button that plays it, and the 3D object reacting. Built after walking the live onboarding as all six roles:
- The toolkit per role and specialty is the live one (`onboard-persona.js`, 39 kits of 8 tools), pulled by `gen.mjs`.
- 18 examples reuse the figures and wording of `onboard-demos.js` and `onboard-case.js` (marked `// app`).
- Antibiogram shows the app's real pooled numbers; RadioAnatome shows the app's own CT slices, flipped as the app flips them.
- The rest is new, AI drafted and waiting for a doctor: see `REVIEW.md`.
- Tools locked for a role (`role-features.js`) say "Example only".

## Every app tool has one home and one 3D object
52 tools in `home.js` HOME_TOOLS, 52 here, none left out. `node check.mjs` fails if one is missing or listed twice.
OncoTree and Cancer Staging say "Opens inside ONCQIS", because the app hides their own tiles when ONCQIS is on.

| Place | Tools | Which |
|---|---|---|
| Medical college | 11 | CliniX (`clinix`), PrepNucleus (`prep`), RadioAnatome (`atlas`), AnatoMotion (`anatomotion`), Tokós (`tokos`), Ophthalmós (`ophthalmos`), Otós (`otos`), Neûron (`neuron`), Psychē (`psyche`), Anaesthetica (`narke`), EndoVision (`endolab`) |
| Night ward | 9 | ICU and Ward (`icu`), Ward Sync (`ward`), Code Blue (`codeblue`), Neonatal (`neo`), Dose calculator (`dosecalc`), Bedside dosing (`dosing`), Insulin (`insulin`), Electrolytes (`electrolytes`), Calculators (`calculators`) |
| Duty room | 10 | Ask MaiK (`askai`), Start Case (`startcase`), Dx Patient (`reasoning`), Dictate (`dictate`), Guides (`guidelines`), NMC eLOGBook (`pglog`), ResearchMD (`research`), CME Credits (`cme`), Colleagues (`kxinbox`), Review content (`review`) |
| Superspeciality hospital | 9 | KardiQ X (`kxlearn`), KardiQ X AI (`kardiox`), ThoreX AI (`thorex`), SknX AI (`sknx`), FundX AI (`retinalscan`), SURGx (`surgx`), Specialty Kits (`speckit`), Hospital (`hospital`), AgentConnect (`agentconnect`) |
| Primary health centre | 6 | Drugs (`drugmenu`), Scan Meds (`interactions`), Antibiogram (`antibiogram`), Syndromes (`syndromes`), Search ICD (`icdsearch`), Scheme Search (`govschemes`) |
| Your clinic | 4 | OPD Queue (`queue`), FollowCare (`followcare`), MAiTRI (`maitri`), Documents (`docs`) |
| Cancer centre | 3 | ONCQIS (`oncohome`), OncoTree (`oncotree`), Cancer Staging (`staging`) |

The first three tools per role and specialty are unchanged from the first version.

## Files
- `src/data.js` roles, specialties, first tools, the 52-tool map, which tools carry the Sample label
- `src/worlds.js` seven places; `src/tools.js`, `src/tools2.js`, `src/tools3.js`, `src/tools4.js` 52 tool objects; `src/skin.js` the skin and dermoscope, `src/ward.js` the ward, `src/hospital.js` the cutaway hospital, `src/story.js` and `story-in.mjs` the app's swarm stories, `src/ctg.js` the CTG monitor, `src/heart.js` the heart (data `src/heart-mesh.js`), `src/neuron.js` the brain (`src/brain.js` is its data, made by `bake-brain.mjs`; `src/mesh.js` unpacks it); `paint-film.mjs`, `paint-scope.mjs`, `paint-skin.js` (through `bake-skin.cjs`) paint the pictures for `gen.mjs`; `src/pill.js` the opening; `src/kit.js` materials, trees, figures
- `src/stage.js` sky by the clock, light, focus blur, automatic picture-quality steps; `src/main.js` steps, touch, panels, saving

Kept: localStorage key `smd-room-demo`, same shape, so old saves load. On save the page also fires `smd:onboard3d` on
`window` with `{role, specialty, first, tools, hour}`; role ids match `onboard-v2.js` ROLES.

Safety: monitors show shapes, never numbers, and say Sample. Token boards, films and traces say Sample. Tokós says its
emergencies are practice drills. Crosses are green or white, because the red cross is a protected emblem.

## Build and size
`npm i esbuild` in any folder, then `NODE_DIR=<that folder> node build.mjs`. It uses the app's own `vendor/three` (r170).
1096 KB, 449 KB zipped. Inside the app three.js (473 KB of it) is
already there. `node gen.mjs` refreshes the data (needs ffmpeg, `cwebp` and Playwright), `NODE_DIR=<folder with meshoptimizer> node bake-brain.mjs` the brain, the same with `bake-heart.mjs` the heart, `node check.mjs` checks the map, the kits and the examples.

## Build
`NODE_DIR=<folder with esbuild and rollup> node build.mjs`. `font-subset.woff2` is the app's Atkinson Hyperlegible Next cut to ASCII plus the four accented
letters used here; a new accented letter in the text needs a new cut (`pyftsubset`).

## Where the kilobytes go (1096 KB, 449 KB zipped)
three.js 473 KB, our code and texts 248 KB, pictures 153 KB, page and styles 28 KB, font 26 KB, brain 26 KB, heart 45 KB.
Pictures: three CT slices 44, skin cut 32, endoscope view 24 and its close-up 15, chest film 16, retina photo 10, mole 7, skin surface 6.
From 906 KB: heart +45 and its code +3 (the toy heart's 4 KB came out), brain +26, capsule +2, CTG monitor +2, swarm stories +87 (the app already ships these files) and their bridge +10, endoscope pictures +8 (finer lining, sharper ulcer), hospital, review page and brain code +8. Tried and dropped: taking the VR headset part out of three.js
saves 7.5 KB and means patching a library. The brain keeps one half (mirrored), no surface that can never be seen, 4 bytes a point and about 1 byte a triangle. The heart's
coronaries are stored as centre lines (3 KB, where their meshes are 33,000 triangles), and the rest keeps 9,700 of about 45,000 triangles.
Inside the app three.js is already there.

## Credits
Brain: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International (reduced, repacked, coloured). This line must stay in the built file; `build.mjs` writes it.
If the intro goes into the app, the credit must also be on a screen the user can open (the 3D Anatomy About screen already carries it). The Z-Anatomy models are share-alike and are not used here.

## Speed
Emulated phone, 4x slowed desktop Chrome with software graphics; a real Pixel 9 holds 60 frames a second at the best picture level (add `#speed` to the link to see it).
- Processor work a frame: 2 to 7 ms, slowest single frame 10.1 ms (budget 16.7 ms). First screen about 1.4 s.
- First opening, 4 s after launch (`test/open.cjs`), longest pause: skin 0.23 to 0.32 s, chest film 0.22, ward 0.20, endoscope 0.21.
- The skin has no fill-in any more: its pictures are decoded and handed to the graphics chip during the welcome screen, and the object appears complete.
  Seen again on 2026-12-26 in a real-time recording (Mac graphics chip, processor slowed 4 times): complete in the first frame it appears in, about 0.8 s after the tap.
- Same recording, old build and new build taking turns: longest pause on opening Neûron 56 to 59 ms (was 55 to 63), Hospital 52 to 69 ms (was 20 to 46), EndoVision 30 ms (same). The very first opening on a cold
  graphics cache is longer: Neûron 230 ms.

## Fits one screen
All 52 finished examples fit without scrolling at 320 x 568, 375 x 667, 667 x 375 and 844 x 390 (`test/try1.cjs <part> <of> <height> <width>`). The step list,
the subtitle or the 3D object step back when room runs out. `test/sizes.cjs` also checks that no panel covers a button or title.

## The mark
It is the imprint on the capsule, the header logo and the badge on each place.
`src/logo.js` is traced from `mark-white.png` in the repo root; `test/logo.cjs` compares the two (97.7% overlap).
