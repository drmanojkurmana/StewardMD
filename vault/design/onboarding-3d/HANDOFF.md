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

## Audit 3: done
Ready card whole; dose calculator re-posed, labelled, rounding shown as a sum; cancer centre tray holds one labelled tool; opening traced from the real mark and
kept face-on; every example fits the smallest iPhones; 52 re-audited (Specialty Kits, ThoreX, SknX, Cancer Staging, eLOGBook, Scan Meds, Insulin, AnatoMotion fixed).

## Open
1. A doctor signs `REVIEW.md` (34 new wordings; nobody has).
2. Live app question: vancomycin infusion time in `onboard-demos.js` line 821 (see the end of `REVIEW.md`). Not changed.
3. Speed on a real phone (`#speed`).
4. Phone held sideways: the example panel scrolls.
5. Owner decides whether it goes into the app, behind an off switch. Nothing is merged or shipped.
