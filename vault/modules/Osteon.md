# Ostéon (Orthopaedics)

- Specialty-engine host like Psychē: `osteon.js` (host), `osteon-loader.js` (only file at boot), `osteon-ui.js` (shared parts, `host._p`), `osteon-core.js` (all rules, no DOM), `osteon.css`. Data in `osteon/`. There is no models folder.
- The name is a working name. It is written in `osteon.js` (title), `osteon-loader.js`, `osteon-ui.js`, the notifications, and the lists that name modules (`home.js`, `onboard-*.js`, `smd-sso.js`, `functions/_module_access.js`, `review-desk.js`, `scripts/apply-reviews.mjs`). Ids and file names can stay when it changes.
- Tabs, by the engine's saved ids: `bedside` = Duty, `bones` = Fractures, `clinic` = Clinic, `tests` = Tools, then Learn. Quiz is left out of the tab bar with `hideTabs` (`specialty-learn.js`) and opens from Learn.
- `PUBLIC = true` in `osteon-loader.js`. To hide it on one phone: `smd_osteon="0"` or `?osteon=0`. Both levels are free. Content is `ai_drafted` and says so on every card until an orthopaedic surgeon signs off.
- Duty (`osteon-duty.js`, `osteon/duty.json`): Limb in danger (steps always in the order bleeding, pulse, compartment, open wound, joint, nerve, cord), limb clocks with deadlines, 18 ward calls, phone handover.
- Fractures (`osteon-bones.js`, `osteon/fractures.json`): skeleton to tap, 49 adult and child cards, and a position check that applies each card's own limits (`limits()` in the core). A limit is never typed in code.
- Clinic (`osteon-clinic.js`, `osteon/clinic.json`): dated follow-up list from the fracture chosen, plus quick answers. Encrypted on the phone per account, never sent. Labels never go in a notification.
- Tools (`osteon-tools.js`, `osteon-measure.js`, `osteon/tools.json`): X-ray ruler on a photo kept in memory only, goniometer, scoliometer, tourniquet timer, scores, screws, approaches, traction, walking tests, plaster sheet in English and Hindi. Operations open SURGX, scores open the calculators, disease pages open the library: nothing is copied.
- Films (`osteon/films/*.webp`): drawn from the app's BodyParts3D bones (CC BY 4.0, credit in `tracks.json` and on each lesson). Never replace one with a patient's X-ray.
- Quiz: `osteon-films.js` (27 films) and `osteon-bank.js` (PrepNucleus subject `orthopaedics`). Run `node tools/osteon-build-mcq.mjs` when the bank version changes.
- Learn: 11 lessons. After a change run `node tools/tokos-learn-index.mjs osteon/learn`, then `git checkout docs/tokos/competency-coverage.md`.
- Left out because no source gave a clear value: a child's radius and ulna shaft angle limits (the RCH table is a picture).
- Tests: `test/osteon-*.test.mjs` and `test/run-osteon-ui.mjs` (GitHub Actions: Osteon UI, pull requests only; `PART=1` to `4` runs a quarter).
