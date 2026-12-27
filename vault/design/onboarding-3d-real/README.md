# The new 3D onboarding: SWITCHED OFF, not in the app yet

This folder holds the whole new intro (real buildings, 21 rooms, 54 tools). The app still opens the intro in `onboard-3d.html` at the repository root, which is unchanged. Nothing in this folder is copied to phones: `scripts/build-www.sh` does not read `vault/`.

- `app/` is the ready version: the page, its opener, `onboard-3d/` with every place and tool, and the tests.
- `app/switch-on.patch` holds the small changes to the app's own files (page token, build script, tests, the Osteon entry in the role kits).
- **To switch it on, only after the owner says yes to phones:** from the repository root run `git apply --3way vault/design/onboarding-3d-real/app/switch-on.patch`, then `cp -r vault/design/onboarding-3d-real/app/onboard-3d vault/design/onboarding-3d-real/app/onboard-3d.html .`, bump the `?v=` token of `onboard-3d.js` in `index.html`, and run `node --test test/onboard-3d.test.mjs`. The test reads the source from `vault/design/onboarding-3d/`, so change that path to `vault/design/onboarding-3d-real/` (page copy: `app/onboard-3d.html`).
- Paths inside the older notes below say `onboarding-3d`; they mean this folder.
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
NODE_DIR=<folder with esbuild and rollup> node build.mjs   # writes StewardMD-3D.html and the shipped onboard-3d.html
node ship-app.mjs <folder of finished places> <repository root>   # writes onboard-3d/
node check.mjs                                             # every app tool has one home, one object, one example
node --test ../../../test/onboard-3d.test.mjs
node test/serve.mjs . 8962 & node test/run-onboard-3d-ui.mjs   # the whole way inside the real app page
```
Never edit `onboard-3d.html` by hand. Credits are at the end of that file.
