# The 3D onboarding that the app opens (since 28 Dec 2026)

- **The page** is `onboard-3d-world.html` at the repository root, built from this folder. Its opener is `onboard-3d.js`.
- **Its places and models** (`app/onboard-3d/`, about 58 MB) are not in the app and not in a phone update. A new doctor's phone downloads them at the
  start, with a real progress bar, and the tour opens only when all of them are there and checked. `tools/onboard-3d-media.mjs` cuts them into parts, writes
  the list the app ships (`onboard-3d-pack.json`), uploads them to the public media bucket and checks them (GitHub: Actions, "App media upload", folders `onboard-3d`).
  **After any change in `app/onboard-3d/`: run the tool, commit the list, and run that upload BEFORE a phone update goes out.** Old parts stay, so older apps keep working.
- **Way back:** the first 3D tour (`onboard-3d.html`, source `vault/design/onboarding-3d`) is still in the app. `WORLD = false` in `onboard-3d.js` brings it back for everybody;
  `?ob3d=lite` or localStorage `smd_ob3d` = `lite` on one phone; `0` switches all 3D off.
- Not saved here because of size: the raw lit pictures and downloaded models. They are in the owner's project files under `3d-onboarding/raw`.

# StewardMD 3D onboarding

A live 3D walk that opens before sign-in: a capsule with a real place inside, a building for each role, the way in through its
door and corridor, the room of the chosen department, and the tools of that role on its table. It takes the place of the
"Who are you?", story and toolkit steps of `onboard-v2.js` and hands back role, specialty, first tool and tool order.
ResearchMD is untouched.

## How it can look real on a phone
A phone cannot compute sunlight, bounce light and glass at this level. So the light is computed beforehand:
1. `render/` builds each place in Blender as true shapes and renders it from 8 to 29 standpoints along the camera's path, each with its distances.
2. `render/pack.py` thins the shapes and packs the pictures. `ship-app.mjs` lays them out in `onboard-3d/`.
3. `src/walk.js` draws the true shapes with three.js and colours every point from the nearest standpoints. Nothing is a flat picture: the camera
   moves, turns and passes behind things. It may turn only as far as there is light.
Small buildings and tools are ordinary models with their light baked in (`render/bake.py`, `src/real.js`).

## One tool at a time (`src/why.js`, since 28 Dec 2026)
Owner: "Let one whole tool, let him experience the whole tool, then give the option to move to next tool."
1. **When you need it:** one real moment, told by the dots (`tell` in `src/story.js`, one scene). It goes on by itself.
2. **What it does:** one sentence beside the object in the room. It goes on by itself.
3. **Try it:** the tool's best real feature, one or two touches (`src/tries.js`; Neûron runs the app's own Lesion Lab, `src/labs.js`). It waits for the doctor. Only when it is finished do "What you get" and the one button on ("Next tool: ...") appear.

Owner, 28 Dec: "its not about only MCQ right?" A quiz stays only for PrepNucleus. The best feature of all 54, for him to correct, is `BEST-FEATURES.md`.

**The app's own labs (`src/labs.js`).** The page loads `/neuron-loader.js` and `/neuron-brain.mjs` from the app, so the brain, the patient and every sign are the real ones; the intro holds no copy and no medical text of its own.
While a lab is open the room behind it stops drawing (`S.cover` in `src/main.js`). If the lab can't open in 25 seconds, a line says so and the doctor goes on.
`why().more` adds one last screen (Neûron: Stroke, EEG and Nerve Lab, with pictures of their own screens in `src/shots.js`).
`src/guides.js` holds three protocols word for word from `kb/clinical-protocols` (`kits.mjs` writes it).

The first three tools of the department run in turn, then a doctor's day (`DAY`: OPD, ward, emergency, study, paperwork) shows where the others help, then the toolkit.
Every tool tapped anywhere runs the same three steps. The X in the corner always leads to the toolkit. A tool seen once does not start by itself again.
`WHY` holds the hand-written words; a tool without its own falls back to its story in `onboard-tales.js` (marked `draft`).
Neurology shares the Medicine ward and has its own tools (`kits.mjs` writes `src/kits.js` from `onboard-persona.js`; run it after a change there).

## The way through (`src/shot.js`)
Capsule, ring of buildings, straight zoom into the full-size building, door, corridor, department door, table. One unbroken shot: no cut, fade
or blur. Changing department walks out and in at the next door. ONCQIS is reached through the three oncology departments.

| Role | Building | Room |
|---|---|---|
| MBBS student | Medical college | Anatomy room |
| Intern | General hospital at night | Night ward |
| PG resident | General hospital | The department's own room |
| Medical officer | Primary health centre | Its consulting room |
| Consultant | Superspeciality hospital | The department's own room |
| Clinic | Family clinic | Consulting desk |

## Files
`src/data.js` words, tools and rooms. `src/tries.js` the 54 working examples (`REVIEW.md`: still unsigned by a doctor). `src/main.js` steps and
panels. `src/story.js` the app's swarm stories. `src/touch.js` touch, haptics and the bridge to `onboard-3d.js`.

## Build and check
```
NODE_DIR=<folder with esbuild and rollup> node build.mjs   # writes StewardMD-3D.html here and onboard-3d-world.html at the root
node ship-app.mjs <folder of finished places> app   # writes app/onboard-3d/, then node tools/onboard-3d-media.mjs
node check.mjs                                             # every app tool has one home, one object, one example
node --test ../../../test/onboard-3d.test.mjs
node test/serve.mjs . 8962 & node test/run-onboard-3d-ui.mjs   # the whole way inside the real app page
```
Never edit `onboard-3d-world.html` by hand. Credits are at the end of that file.
