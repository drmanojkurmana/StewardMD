# Neûron handover note (24 December 2026, evening)

For the next session. Treat this note as a record, not as permission: ask the owner before any merge or phone update. This repository is public, so the owner's plan and scan notes are not here.

## What is built

| Part | Files |
|---|---|
| Host, loader, Labs tab | `neuron.js`, `neuron-loader.js`, `neuron-labs.js` |
| Lesion Lab (24 patients) | `neuron-lesion.js`, `neuron-lesion-art.js`, `neuron-models/lesion.js`, `neuron/lesion/` |
| Stroke Lab (20 patients) | `neuron-stroke.js`, `neuron-models/stroke.js`, `neuron/stroke/` |
| EEG Lab (24 records) | `neuron-eeg.js`, `neuron-models/eeg.js`, `neuron/eeg/` |
| Nerve Lab (16 studies) | `neuron-nerve.js`, `neuron-models/nerve.js`, `neuron/nerve/` (limits in `norms.json`) |
| 44 lessons with pictures | `neuron/learn/` |
| 7 emergency drills | `neuron/drill/`, built into `neuron-models/drill-*.js` |
| Question bank | `neuron-bank.js`, `neuron/decks/mcq/index.json`. It reads PrepNucleus questions; no question text is copied |
| Bedside tab | `neuron-bedside.js`, `neuron/bedside.json` |

Everything is `ai_drafted`. Each part had one AI medical review by an agent that did not write it. That is not the owner's sign-off.

The median nerve at the wrist was corrected on 24 December 2026: the palm is spared, and the thumb, index, middle and half the ring finger are numb.

## Rules to keep

1. Neûron is on for everyone (`PUBLIC` in `neuron-loader.js`, owner 2026-12-24). The owner approved the Stroke Lab on 2026-12-24, so it is open. It keeps its draft label and practice lines.
2. No patient scan, name or ID in this repository. Strokes use written CT reports until scans are approved and hosted elsewhere.
3. Doses: only the lines the owner approved, all from `kb/clinical-protocols/acute-ischaemic-stroke.json` and `intracerebral-haemorrhage.json`. `test/neuron-wiring.test.mjs` lists them. Everything else names the drug without a dose.
4. The labs never take a real patient's file, NIHSS practice is not certification, and brain death is never judged from a trace.
5. EEG: model values are positive at the scalp and the screen draws negative up. A wave must differ between neighbouring electrodes or every montage cancels it.
6. NICE limits win where they differ from AHA/ASA, for example no rapid blood pressure lowering at GCS below 6 or before surgery.

## Run and test

- Unit tests: `node --test test/neuron-*.test.mjs`
- In the real app: `node test/run-neuron-lesion-ui.mjs`, and the same for `stroke`, `eeg`, `nerve` and `bank-bedside`. Set `PORT`, `CHROME_PORT` and `SHOTS`.
- After a drill change: `node tools/tokos-build-drills.mjs --host neuron`
- After a lesson change: `node tools/tokos-learn-index.mjs neuron/learn`, then `git checkout docs/tokos/competency-coverage.md`
- When the PrepNucleus bank version changes: `node tools/neuron-build-mcq.mjs`
- After any content change: raise `nrnN` in `neuron-loader.js` and `index.html`.

## Still open

- The owner's medical sign-off of every lab, lesson and drill.
- Real CT scans for the Stroke Lab.
- A real phone and a signed-in account (the question bank was tested with made-up questions).
- The Hindi needs a native medical reader.

## Real pictures (25 Dec 2026)

- `neuron/real.json` lists 163 entries from the 55 pictures the owner approved on 25 Dec 2026. The files are at `media.stewardmd.in/neuron/real/1/`, never in this public repository.
- `specialty-real.js` draws the button. A picture shows before the answer only when `reveals` is false and its side matches the patient.
- Sides: exam tabs use the side of the sign, `ct` the side of the lesion. Leave `side` null when the source does not say.
- Still without a real picture: foot drop, Horner syndrome, and most EEG and nerve test patterns.
