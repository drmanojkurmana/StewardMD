# The living patient

One lifelike person to examine, shared by [[Neuron|Neûron]], [[Otós]] and [[Ophthalmós]]. Built 2026-12-29 (owner: "I want our 3D models of humans to be this good in Neuron or otos or opthalmos", with a reel of another product as the bar).

- **Entry points:** first row of the Labs tab in Neûron and Otós, a simulator row in Ophthalmós. `LIVING_EXAM.open("n" | "p" | "o")`.
- **Off switch:** `localStorage smd_livingface = "0"`. The labs then show the older 3D patient (`specialty-patient.mjs`), which is also the fallback when the phone has no WebGL2 or a file fails.
- **Files:** `living-exam.js` (loads with each module: engine, lab figures, screen), `living-exam-model.js` (rules, no page), `living-exam.css`, `living-face.mjs` + `living-face-geo.mjs` + `living-face-light.mjs` (renderer on the vendored three.js), `living-face/` (6.8 MB: shapes and painted skin of three made-up people, `CREDITS.md` must stay). Authoring: `tools/living-face/`.
- **Rules come from one place.** Eye muscles, nerves, pupils and lids are `ophthalmos-neuro.js` (synced file, never edited here). `living-exam-model.js` adds the face, nystagmus, head impulse, a comitant squint, tiring lids and thyroid lids. Every "This patient" line in Step by step is worked out from the model, so words and picture cannot disagree.
- **Conventions:** right and left are the patient's. Eye x plus is to the patient's right, y plus is up, t plus is intorsion.
- **Older labs:** `neuron-patient.js` (`living()`) and `otos-vertigo.js` (`lifelike()`) hand figures that show only a face or the eyes to `LIVING_EXAM.figure()`. The body, the tongue and the couch stay with the older patient.
- **How it looks real:** skin light is spread in texture space, one studio light set for skin, eyes and hair, a refracted iris under a wet cornea, thousands of separate brow, lash, beard and scalp hairs, folds that open with the movement. A slow phone gets fewer pixels while things move.
- **Status:** all clinical words are drafts. Not yet reviewed by a neurologist, ophthalmologist or ENT surgeon.
- **Tests:** `test/living-exam.test.mjs`, `MOD=neuron|otos|ophthalmos|labs|off node test/run-living-exam-ui.mjs`. `test/run-neuron-patient-ui.mjs` tests the older patient with the living one switched off.
- **Bump:** `V` in `living-exam.js`, the three `?v=` in `living-face.mjs`, and the tag in `index.html`.
