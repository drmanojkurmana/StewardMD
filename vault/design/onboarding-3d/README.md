# StewardMD 3D onboarding (prototype)

Status: preview for the owner, 2026-12-25. NOT wired into the app, not merged, not shipped. The live onboarding is still
`onboard-v2.js`; sign-up, "Continue with free" and the paywall-last order live there and are untouched. ResearchMD is untouched.

`StewardMD-3D.html` is one offline file (three.js, font and logo inside, no network). It replaces the first version, which
was one round tower with a floor per role. Owner rule: no single big building.

Flow, same as the first version: capsule, role, specialty, toolkit, order, save and restore. New: "See where every tool lives".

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

The first three tools a user sees per role and specialty are unchanged from the first version (24 of the 52).

## Files
- `src/data.js` roles, specialties, first tools, the 52-tool map, which tools carry the Sample label
- `src/worlds.js` seven places; `src/tools.js` and `src/tools2.js` 52 tool objects; `src/kit.js` materials, trees, figures
- `src/stage.js` sky by the clock, light, focus blur, automatic picture-quality steps; `src/main.js` steps, touch, panels, saving

Kept: localStorage key `smd-room-demo`, same shape, so old saves load. On save the page also fires `smd:onboard3d` on
`window` with `{role, specialty, first, tools, hour}`; role ids match `onboard-v2.js` ROLES.

Safety: monitors show shapes, never numbers, and say Sample. Token boards, films and traces say Sample. Tokós says its
emergencies are practice drills. Crosses are green or white, because the red cross is a protected emblem.

## Build and size
`npm i esbuild` in any folder, then `NODE_DIR=<that folder> node build.mjs`. It uses the app's own `vendor/three` (r170).
922 KB, 296 KB zipped. Our own code is 162 KB; inside the app three.js is already there.

## Speed
Processor work per frame, 4x slowed desktop Chrome: 3.5 to 7 ms typical, slowest 17 ms, budget 16.7 ms. 80 to 150 draws,
290k to 440k triangles including shadows. First screen 1.5 s at 4x slowed. The graphics side is NOT measured on a phone:
open the page with `#speed` at the end of the link to see live frames a second on the device.
