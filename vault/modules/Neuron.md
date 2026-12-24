# Neûron (Neurology)

- Stage 1, 2026-12-24. Specialty-engine host like Otós: `neuron.js` (host), `neuron-loader.js` (only file at boot), `neuron-labs.js` (hub), `neuron-lesion.js` + `neuron-lesion-art.js` (Lesion Lab), `neuron.css`. Data in `neuron/`, model in `neuron-models/lesion.js`.
- On for everyone since 2026-12-24 (owner: "make neuron available to all"): `PUBLIC = true` in `neuron-loader.js`. `smd_neuron="0"` or `?neuron=0` hides it. The content is still an AI draft and every screen says so.
- It loads `otos.css` and `otos-labs.css` for the shared lab parts and sets its own colours. A change to those two files changes Neûron too.
- Lesion Lab: a lesion cuts pathways, every sign follows. 24 patients, 32 places, 12 lessons, English and Hindi. `neuron/lesion/truth.json` is the check table (tests only, not shipped).
- Stroke Lab is listed but closed (`locked`). It opens only after the owner approves the stroke and bleed protocols. Do not unlock it from code alone.
- Question bank: `neuron-bank.js` reads the PrepNucleus subject `ss-neurology` through `PREP.loadItems`, so sign-in, fixes, withdrawn questions and the PrepPro free limit still apply. `neuron/decks/mcq/index.json` holds topic names and counts only: run `node tools/neuron-build-mcq.mjs` when the bank version in `prep.js` changes. No search, no picture questions, no overlay sets.
- Bedside tab: `neuron-bedside.js` + `neuron-bedside.css`, data `neuron/bedside.json`. Calculators and protocols are lifted above Neûron (`html.nrn-lift`), and its `back()` closes them first.
- All content is `ai_drafted`. Rules and check table: `docs/neuron/`.
- Tests: `test/neuron-*.test.mjs`, `test/run-neuron-lesion-ui.mjs` (uses `otos-harness.mjs`).
