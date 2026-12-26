# StewardMD 3D onboarding (prototype)

Status: preview for the owner, 2026-12-25. NOT wired into the app, not merged, not shipped. The live onboarding is still
`onboard-v2.js`; sign-up, "Continue with free" and the paywall-last order live there and are untouched. ResearchMD is untouched.

`StewardMD-3D.html` is one offline file (three.js, font and logo inside, no network). It replaces the first version, which
was one round tower with a floor per role. Owner rule: no single big building.

Flow: the StewardMD mark as a pill (M half, D half, the S turns like a lock), role, specialty, toolkit, order, save and restore,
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
- `src/worlds.js` seven places; `src/tools.js`, `src/tools2.js`, `src/tools3.js`, `src/tools4.js` 52 tool objects; `src/derm.js` painted skin; `src/skin.js` the skin and dermoscope; `paint-scope.mjs` paints the endoscope view; `src/pill.js` the opening; `src/kit.js` materials, trees, figures
- `src/stage.js` sky by the clock, light, focus blur, automatic picture-quality steps; `src/main.js` steps, touch, panels, saving

Kept: localStorage key `smd-room-demo`, same shape, so old saves load. On save the page also fires `smd:onboard3d` on
`window` with `{role, specialty, first, tools, hour}`; role ids match `onboard-v2.js` ROLES.

Safety: monitors show shapes, never numbers, and say Sample. Token boards, films and traces say Sample. Tokós says its
emergencies are practice drills. Crosses are green or white, because the red cross is a protected emblem.

## Build and size
`npm i esbuild` in any folder, then `NODE_DIR=<that folder> node build.mjs`. It uses the app's own `vendor/three` (r170).
884 KB, 324 KB zipped (was 1048 and 366: unused parts of three.js, unused shaders, a trimmed font and a drawn logo; nothing visible changed). Our own code and data is 290 KB (64 KB of it CT slices and the retina photo); inside the app three.js is
already there. `node gen.mjs` refreshes the data (needs ffmpeg), `node check.mjs` checks the map, the kits and the examples.

## Build
`NODE_DIR=<folder with esbuild and rollup> node build.mjs`. `font-subset.woff2` is the app's Atkinson Hyperlegible Next cut to ASCII plus the four accented
letters used here; a new accented letter in the text needs a new cut (`pyftsubset`).

## Speed (measured again after the skin rebuild)
All on an emulated phone, 4x slowed desktop Chrome with software graphics. No real phone has been measured: add `#speed` to the link on one.
- Processor work a frame: 3 to 8 ms (slowest single frame 11.8 ms, budget 16.7 ms); the skin example 4.7 ms (slowest 14.8). 63 to 191 draws, 167k to 493k triangles.
- First screen: about 1.4 s.
- First opening of the skin, 4 s after launch (`test/open.cjs`): longest pause 0.26 to 0.35 s, was about 0.92 s before audit 6. EndoVision 0.29 s, Dictate 0.29 s.
  Painted detail is complete after 1.2 to 1.4 s; plain layer colours show until then. Painting is cut into slices, the graphics code is prepared on the welcome screen.
- Slowest first opening of a tool, script only: Ask MaiK 0.35 s, middle 0.05 s.

## Fits one screen
All 52 finished examples fit without scrolling at 320 x 568, 375 x 667, 667 x 375 and 844 x 390 (`test/try1.cjs <part> <of> <height> <width>`). The step list,
the subtitle or the 3D object step back when room runs out. `test/sizes.cjs` also checks that no panel covers a button or title.

## The mark
`src/logo.js` is traced from `mark-white.png` in the repo root; `test/logo.cjs` compares the two (97.7% overlap).
