# Otós (Ear, Nose and Throat)

- **What:** ENT learning module for MBBS and residents, a host on the [[Specialty Engine]] after [[Tokós]] and [[Narkē]].
  Learn (8 units, 50 lessons), Test (4,151 MedMCQA questions, 7 emergency drills) and **Labs**, four hands-on instruments.
- **Flag:** `smd_otos` (kill switch "0") and `?otos=0`. Home tile `act: "otos"` is ON for all, and **both levels are free**
  while the app is in testing (owner 2026-12-24): `levels.free` lists both, so the engine's Pro and trial gates answer
  "open"; `smd-sso.js` and `functions/_module_access.js` carry `plan: "free"`. Route `stewardmd://otos`.
- **Status:** everything is `ai_drafted` and carries the draft footer. No ENT surgeon has reviewed it. Open clinical points are
  listed under "Needs an ENT surgeon" in `docs/otos/check-*.md` and "Verify" in `docs/otos/rules-*.md`.

## Files
- `otos-loader.js` (only boot file, token `otoN`), `otos.js` (host config), `otos.css` (palette on `.ots-root`).
- `otos-labs.js` (Labs tab, case lists, answers, progress in `store.otos[lab][case]`, the round scope plate), `otos-labs.css`,
  `otos-hearing.js`, `otos-vertigo.js`, `otos-ear.js`, `otos-scope.js` (screens).
- `otos-3d.mjs`: every 3D view on the vendored three.js, imported by the first lab that needs it. Everything is drawn from
  numbers in the content files; no patient photographs (no eardrum image set has a confirmed licence).
- `otos-models/hearing.js`, `vertigo.js`, `scope.js`: pure rules, no DOM. `drill-*.js` are generated
  (`node tools/tokos-build-drills.mjs --host otos`).
- `otos/hearing|vertigo|ear|scope/`: cases, manoeuvres, findings. `otos/learn/`: built with
  `node tools/tokos-learn-index.mjs otos/learn`. `otos/decks/mcq/`: built with `tools/otos-build-mcq.mjs`.

## The labs
- **Hearing:** one hidden ear state drives audiogram, Rinne, Weber and tympanogram. Masking noise follows the same air and
  bone paths as the tone, which is where the plateau, overmasking and the masking dilemma come from.
- **Vertigo:** eye movements are worked out from canal physiology and compared row by row with an independently written table
  (`otos/vertigo/truth.json`, 198 rows, test only). Debris is a particle in the canal under gravity, so a manoeuvre clears
  only the side it should.
- **Ear:** pinna traction by age, drum with 25 findings, landmark finding on both ears, puff of air.
- **Scope:** three nasal passes, larynx breathing and speaking, 31 findings. Supraglottitis is not scoped until the learner
  calls the airway team.

## Gotchas
- **"photos" contains "otos".** Use word boundaries in every search, regex and glob.
- **Left and right.** All directions are the patient's. `vertigo.toScreen()` and `scope.VIEWS` are the only places that turn
  them into what an examiner sees. A camera cannot mirror: on a flexible scope from the front, the front of the larynx is at
  the BOTTOM and the patient's right cord is on the viewer's left. "Front at top, right on the left" is the mirror view only.
- The question bank's text repair must keep `ca` (carcinoma), or it becomes "Cart" (`tools/otos-build-mcq.mjs`).
- `leave()` clears the way back, and a lesson file loads after it, so `A.ollesson` sets the return once the lesson shows.
- NMC 2024 ENT competency codes are not mapped yet: the NMC server was down on 2026-12-24. Take them from the PDF only.

## Tests
`test/otos-hearing|vertigo|scope|wiring|mcq-deck.test.mjs`. Browser: `run-otos-app-ui`, `run-otos-hearing-ui`,
`run-otos-labs-ui` (`LAB=vertigo|ear|scope`), CI `.github/workflows/otos-ui.yml`. `test/otos-3d-preview.html?k=ear|larynx|nose|patient`
draws every finding on one sheet for a visual check.
