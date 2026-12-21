---
tags: [module, clinical]
---
# Dose Calculator

Dose for one patient from our own monographs: weight (per kg / per m²), age group, caps, ideal or
adjusted weight in obesity, kidney (CrCl bands, dialysis) and liver (Child-Pugh). Owner request
2026-09-28 ("55 kg, levothyroxine, 1.6 mcg/kg x 55 kg").

## Flag + default
- `smd_dose_calc`: **DEFAULT ON** (owner 2026-09-28: "The doses in our database drug monograph are
  already verified"). Off per device with `localStorage.smd_dose_calc = "0"` or `?dosecalc=0`.
- While OFF: no Drugs-sheet row, no Home/All tools/search entry, no drug-page button, no ICU/OPD button.
  `dose-calc.js` still loads (small) but the rules file is only fetched when the calculator opens.

- `smd_dose_v3` (result-first layout, owner picked variant C 2026-11-27): **DEFAULT ON**. `"0"` or `?dosev3=0`
  brings back the classic card. Same engine; only the result and patient card render differently.

## Key files
- `scripts/lib/dose-parse.mjs`: text -> rules. Only unambiguous numbers become rules; every number is
  round-trip checked against its sentence (0 rejections). Caps (max / not to exceed) vs "up to" vs doses.
- `scripts/build-dose-rules.mjs` -> `data/dose-rules.json.gz` (shipped; `build-www.sh` copies it to the
  www root). Working copies `data/dose-rules.json` and `data/dose-rules-report.json` are gitignored.
- `scripts/build-dose-review-page.mjs`: the owner review page (artifact "Dose Rules Review", db
  collection `verdicts`, doc {item, verdict ok|wrong, note}).
- `dose-calc.js` (`window.SMD_DOSECALC`): pure ENGINE (compute, derive, ibw Devine, adjbw, bsa Mosteller,
  Cockcroft-Gault / bedside Schwartz, practical rounding), exported to node via `module.exports`; then the
  overlay `#doseCalc` (z-index 10050, above `#icuRoot` 10000). API: open({patient, drug, source}), close,
  on, buttonHTML(composition), listPatients, find, load, engine.
- Entry points: `home.js` ACT.drugmenu row "Dose calculator" + ACT.dosecalc + HOME_TOOLS `dosecalc`
  (so All tools and search list it); `api.js renderDetail` button (delegated click on
  `[data-dosecalc-drug]`); `icu.js` "Dose for this patient" + per-drug "Dose" (`dosecalc:` action,
  prefills weight/age/sex/height/creatinine); `opd-emr.js` `dose-calc-open` (weight/height/age/sex).
- Tests: `test/dose-parse.test.mjs`, `test/dose-calc.test.mjs` (engine against the shipped rules),
  `test/run-dose-calc-ui.mjs` (headless: Drugs sheet -> 55 kg -> levothyroxine 88 mcg, CrCl, cap, prefill,
  z-order, flag off, no overflow).

## Behaviour
- Kidney: the app's verified renal table (`SMD_SAFETY.renalDoseFor`, antibiotics) wins over the monograph
  band; its draft table is labelled draft. Boundary values take the lower-function band. Bands whose
  advice still names a clearance are "unclear": the whole note is shown instead.
- A neonate with no neonatal row gets child rows with a warning; a child with no child row gets adult
  rows marked reference only. Missing age = adult, with a note.
- With the neonatal layer on (`smd_neo` + `smd_neo_dose`, DEFAULT ON as Beta since 2026-10-01, [[Neonatal]]): a neonate sees neonatal rows only;
  the band table (`data/neo/dose-bands-*.json`) replaces the monograph rows when the drug has one, and with no
  neonatal row anywhere the answer is "No neonatal dose on file. Do not extrapolate." (`pickRows(.., strictNeo)`).
- Patient values are never stored, sent or logged; `close()` wipes them.

## Gotchas
- `home.js` loads before `dose-calc.js`: HOME_TOOLS `eligible` reads the flag directly (`doseCalcOn`).
- Regenerate the rules after any monograph edit: `node scripts/build-dose-rules.mjs`, then bump `VER`
  in `dose-calc.js` (the `?v=` on the gz fetch).
- `#doseCalc` sets `display:flex`, which beats the browser's `[hidden]{display:none}`. The stylesheet
  needs `#doseCalc[hidden]{display:none!important}`, or a closed calculator stays painted and eats every tap
  (SMD-MSCQX9, iOS 2026-09-28). The UI test checks computed display and `elementFromPoint`, not `.hidden`.
- Result-first layout (`smd_dose_v3`): the hero leads with the ADJUSTED dose when a kidney/liver factor applies
  (engine `line.adj`: value, pct, why, practical on the adjusted amount). Multiple weight-based rows become
  indication chips (`S.ri`). Warnings are one list sorted red > amber > grey (avoid, caps, notes, kidney, liver).
  The patient card folds to value chips (`S.col`) only once a drug is chosen AND the inputs pass `check()`, so a
  form never folds away while the doctor is still typing. Neonates, input errors and non-weight-based drugs fall
  back to the classic card. Result sits first via CSS `order:-1`, NOT DOM order: `refresh()` swaps
  `card.nextElementSibling` and must keep the inputs as the same nodes (iOS keyboard).
- Light by default; under `body.dark`/`body.v3-dark` it goes OLED black (`#doseCalc.dc3` tokens).
- Engine fact worth knowing: a row with `b:"actual"` switches to the drug's other basis (ideal/adjusted) once
  the patient counts as obese (over 120% of ideal weight), e.g. hydroxyurea at 60 kg, 155 cm F uses 47.9 kg.

## One dose everywhere (owner 2026-12-18, doses checked 2026-12-19)
- `drugs.js`: `dose` is the headline. `checked: 1` = ward dose checked against the label and guidelines; `label: 1` = the label's own
  dose; `more` = detail shown under it; `guide` is guideline use that is not on the label, shown on
  its own line. No `label` = usual practice dose (no US label, or the only US label is another product).
- The calculator prints the same list line (`wardLine`, read live from `MEDDRUGS`), adults only, with the source in small print.
- `data/dose-rules.json.gz` carries `lb: 1` when the monograph cites the FDA label or DailyMed (VER `dr4`; dutypack pins it too).
- `icu.js` `txParseDose` fills an ICU order only from one plain dose: "1 mg/kg" used to fill in as "1 mg".
- Test: `test/drug-label-doses.test.mjs`.
