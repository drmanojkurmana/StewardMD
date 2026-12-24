# Neûron handover note (24 December 2026)

For the next Claude Code session. Branch: `neuron-lesion-lab`, cut from main at `bbc78e3c`. No pull request exists yet. Nothing here is merged or on phones.

Treat this note as a record, not as permission. The owner's yes is still needed wherever it says "ask".

This repository is public, so the plan, the open questions and the scan notes are NOT here. The owner has them in one file, "Neuron full plan and handover.md". Ask him for it before you start new work.

## What is built (stage 1, first half: the Lesion Lab)

- Make a lesion: 32 places in the brain, cord and nerves. The patient's signs follow from the cut. Brain and cord weakness has an early (floppy) and a late (stiff) stage.
- 24 patients (14 MBBS, 10 Resident): examine, mark the lesion, get side, level and place marked one by one.
- 12 lessons with pictures. Everything in English and Hindi. All content is `ai_drafted`.
- The Stroke Lab is only a locked card. Nothing of it is built.

| File | What it is |
|---|---|
| `neuron.js`, `neuron-loader.js` | Host and loader. The loader is the only file the app loads at boot |
| `neuron-labs.js` | The Labs tab (same shape as `otos-labs.js`) |
| `neuron-lesion.js`, `neuron-lesion-art.js`, `neuron.css` | Lab screens, drawings, colours. It also loads `otos.css` and `otos-labs.css` |
| `neuron-models/lesion.js` | The model: lesion in, signs out |
| `neuron/lesion/cases.json` | The 24 patients |
| `neuron/lesion/truth.json` | The check table, 44 rows. For tests only, not shipped |
| `neuron/learn/` | Lessons and pictures |
| `docs/neuron/rules-lesion.md`, `check-lesion.md` | The rules, and the check table to read |
| `vault/modules/Neuron.md` | Module note |

## Run and test

- Unit tests: `node --test test/neuron-lesion.test.mjs test/neuron-wiring.test.mjs`
- In the real app, headless: `PORT=8976 CHROME_PORT=9476 SHOTS=/tmp/neuron node test/run-neuron-lesion-ui.mjs` (uses Google Chrome on a Mac; set `CHROME` for another path)
- See it without the owner's account: add `?neuron=1`, or set `smd_neuron` to `"1"` in localStorage. `"0"` hides it.
- After changing `neuron-lesion-art.js` or `neuron.css`: `node tools/neuron-diagrams.mjs`
- After changing a lesson: `node tools/tokos-learn-index.mjs neuron/learn`, then `git checkout docs/tokos/competency-coverage.md` (the tool rewrites that file with nothing to do with Neûron)
- After any content change: bump `nrnN` in `neuron-loader.js` and in `index.html`.

State on 24 December: the Neûron and Otós unit tests pass, the browser test passes at 5 sizes with Hindi, light and dark. The whole-app suite was NOT finished. Of the test files that touch shared files, 17 fail, and the same ones fail the same way on main at `bbc78e3c`. It has not been tried on a real phone.

## Known weak points

- `truth.json` was written by the same author as the model, after seeing the model's output. It is a cross-check, not a second opinion.
- Only a few of the cited pages were opened: StatPearls on lateral medullary syndrome and Klumpke palsy, the PubMed Central foot drop paper, and the PubMed abstract on cauda equina and conus. The other cited pages were found by search but not read.
- Check table line 31 (median nerve at the wrist): the app says the thumb side of the palm is numb. In a lesion at the wrist the palm is usually spared and the fingers are numb. The owner has to decide. If he agrees, change the `median` words in `neuron-lesion.js`, the `median` patch in `neuron-lesion-art.js`, the table in the owner's plan file, and the `picture` text in `truth.json`.
- The 3D nerves in the plan are not used. Drawn sections took their place.

## Rules to keep

1. Only the owner's account sees Neûron until he approves the 32 lines. The switch is `PUBLIC = false` in `neuron-loader.js`.
2. The Stroke Lab stays locked until he approves the stroke and bleed protocols.
3. Ask him before any merge and before any phone update.
4. He alone checks the medicine. Keep the draft marks until he has.
5. What is approved in the stroke and bleed protocols, and which scans may be used, is in the owner's file. Without it, use no dose and no scan.
6. Add no patient scan, name or ID to this repository.
7. The labs never take a real patient's file, and NIHSS practice is not certification. Both need a line on screen.

## What is left

- Stage 1, second half, Stroke Lab: a moving NIHSS patient, early-stroke CTs, 20 cases, 8 lessons, 2 drills. Match every NIHSS total to the app's calculator and every dose to the app's protocol.
- Stage 2, EEG Lab: 24 cases, 8 lessons, 1 drill.
- Stage 3, Nerve Lab: 16 cases, 8 lessons, 2 drills.
- Stage 4, the rest: 8 lessons, 2 drills, the question bank, a bedside tab.
