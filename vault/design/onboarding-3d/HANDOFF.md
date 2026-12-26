# State of the 3D onboarding (read this first)

Decision (audit 3, 2026-12-25): CHANGE THE DESIGN FIRST. Not in the app, not merged, not shipped. Owner has not tried it on a phone.
One branch: `claude/keen-dijkstra-8i544v`. Private preview: claude.ai artifact 33c51375-89af-47c0-8658-031cbe1ba41c.

Rules in force: no single big building; each role its own place and sky; tools never float; abstract faceless figures; no invented figure,
dose or source; Sample or Example on anything made up; Tokos emergencies are drills; ResearchMD untouched; old teal to sand gradient kept
on the opening; three.js from `vendor/three` only; no network; no em-dash in app text.

Map: `src/data.js` (places, 52-tool map), `src/tries.js` + `src/try.js` (examples), `src/tools*.js` (objects), `src/worlds.js` (places),
`src/pill.js` (SMD opening), `src/stage.js` (sky, light, blur), `src/main.js` (steps), `gen.mjs` (app data), `check.mjs` (map check).
Build: `NODE_DIR=<folder with esbuild> node build.mjs`. Tests in `test/` (Playwright): `flow.cjs A|B|C|D|E` (63 checks),
`try1.cjs <part> <of> <height>` (every example, fit), `sizes.cjs`, `con2.cjs` (contrast), `pa.cjs` and `pb.cjs` (speed), `shots2.cjs` (screenshots).

## Audits 3 and 4: done
Ready screen is one cream sheet with the place filling the space above it (no card, no leather, no medal, Replay is a quiet link). Arm and skin block rebuilt in
`src/tools4.js`. Sideways phones have their own two-column layout. File cut from 1048 to 839 KB. `REVIEW.md` is a sign-off checklist by clinical risk.

## Open
1. URGENT, live app: vancomycin infusion time, `onboard-demos.js` lines 821 and 824. Top of `REVIEW.md`. Do not change it without the owner's word.
2. A doctor signs `REVIEW.md`. Nobody has.
3. Speed on a real phone (`#speed`).
4. Owner decides whether it goes into the app, behind an off switch. Nothing is merged or shipped.
