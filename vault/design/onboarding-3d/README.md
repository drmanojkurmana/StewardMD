# StewardMD 3D onboarding (prototype)

Status: preview for the owner, 2026-12-25. NOT wired into the app. The live onboarding is still `onboard-v2.js`.

`StewardMD-3D.html` is one offline file (three.js, font and logo inside, no network). It replaces the first version, which
was one round tower with a floor per role. Owner rule: no single big building, each role and tool gets its own place.

Flow (same six steps and choices as the first version): capsule, role, specialty, toolkit, order, saved.
- `src/data.js` roles, 12 specialties and first tools, carried over unchanged
- `src/worlds.js` six places: medical college, night ward, duty room, superspeciality hospital, PHC, own clinic
- `src/tools.js` 24 tool models, each with a tap action
- `src/stage.js` sky by the clock, light, focus blur, automatic picture-quality steps for slow phones
- `src/main.js` steps, touch, panels, saving

Kept: localStorage key `smd-room-demo` with the same shape, so old saves load. On save the page also fires
`smd:onboard3d` on `window` with `{role, specialty, first, tools, hour}`; role ids match `onboard-v2.js` ROLES.

Monitors show shapes only, never numbers, so nothing can be read as a patient's value. Crosses are green or white because the
red cross is a protected emblem.

Build: `npm i three@0.188 esbuild` in any folder, then `NODE_DIR=<that folder> node build.mjs`.

Not checked yet: frame rate, heat and battery on a real iPhone or Android phone.
