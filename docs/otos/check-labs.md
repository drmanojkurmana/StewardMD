# Independent medical check: Otós labs and drills

Files checked:
- `otos/hearing/cases.json` (24 cases)
- `otos/vertigo/cases.json` (20 cases)
- `otos/vertigo/manoeuvres.json` (8 manoeuvres)
- `otos/ear/findings.json` (13 landmarks, 25 findings)
- `otos/scope/content.json` (4 routes, 14 nose findings, 17 larynx findings)
- `docs/otos/rules-scope.md` (rules S7 to S9 rewritten)
- All 7 drill files in `otos/drill/`: `battery.json`, `deepneck.json`, `epistaxis.json`, `stridor.json`, `suddenloss.json`, `tonsilbleed.json`, `trachy.json` (no factual errors found, so no drill file was edited and `tokos-build-drills.mjs` was not needed)

## Flexible transnasal laryngoscopy orientation (with evidence)

On a **flexible transnasal laryngoscope** passed from the front of a sitting patient with the camera upright and the tip flexed down 90 degrees (unmirrored camera):
- **Anterior (epiglottis, anterior commissure)** is at the **BOTTOM (6 o'clock)**.
- **Posterior (arytenoids, interarytenoid area)** is at the **TOP (12 o'clock)**.
- **Patient's RIGHT vocal fold** is on the **VIEWER'S LEFT**.
- **Patient's LEFT vocal fold** is on the **VIEWER'S RIGHT**.

### Why both "anterior at top" and "patient's right on viewer's left" cannot hold for an unmirrored camera

Take a right-handed frame on the sitting patient: `+x` patient's left, `+y` up (head), `+z` anterior (towards the examiner).
1. Entering the nose pointing posteriorly: forward `= (0, 0, -1)`, camera up `= (0, 1, 0)`, camera right `= forward x up = (1, 0, 0)` (patient's left).
2. Flexing the tip 90 degrees down to look straight at the glottis: forward `= (0, -1, 0)`, camera up `= (0, 0, -1)` (posterior), camera right `= (0, -1, 0) x (0, 0, -1) = (1, 0, 0)` (patient's left).

A camera without software flipping is a proper 3D rotation (determinant `+1`). Rotating it 180 degrees in-plane yields the **theatre view** (anterior at top, patient's right on viewer's right). Only a single **mirror reflection** (determinant `-1`) puts both anterior at the top and patient's right on the viewer's left. That matches `otos-models/scope.js`:
- `mirror`: `{ x: -1, y: 1 }`, `mirrored: true`
- `camera`: `{ x: -1, y: -1 }`, `mirrored: false`
- `theatre`: `{ x: 1, y: 1 }`, `mirrored: false`

Sources checked:
- University of Iowa Head and Neck Protocols, Transcutaneous Injection Laryngoplasty (anterior commissure at the bottom on transnasal laryngoscope view; search result from `uiowa.edu`).
- Laryngopedia (right vocal fold on left of screen; anterior commissure at bottom; search result from `laryngopedia.com`).
- MSD Manuals, Flexible Laryngoscopy (epiglottis at bottom / 6 o'clock, arytenoids at top; search result from `msdmanuals.com`).
- `otos-models/scope.js` (lines 11 to 18) and `test/otos-scope.test.mjs` (lines 10 to 23).

## Table of changes

| File | Field | Was | Now | Source |
|---|---|---|---|---|
| `docs/otos/rules-scope.md` | Rules S7, S8, S9 | Claimed flexible camera and rigid 70-degree scopes both show anterior at top and patient's right on viewer's left ("matches axial CT and the mirror view") | Separated mirror (front top, R left, mirrored), unmirrored flexible camera (front bottom, R left, not mirrored), rigid 70-degree (depends on prism/processor), and theatre (front top, R right, 180-degree rotation from camera) | `otos-models/scope.js`; UIowa / Laryngopedia / MSD Manuals summaries above |
| `otos/scope/content.json` | `routes[3].steps[4].where` (`lx_glottis_rest`, en + hi) | `Clinic view: patient's right is on viewer's left, anterior is top` (and matching Hindi) | `Flexible camera view: patient's right is on viewer's left, anterior is bottom (mirror view flips front to top)` (and matching Hindi) | `otos-models/scope.js`; rigid-body geometry above |
| `otos/ear/findings.json` | `landmarks[quadrant_ps].note` (en + hi) | Overlies the incus, stapes and **round window niche** | Overlies the incus, stapes and **oval window** | Middle-ear projection anatomy (`mednexus.org` search result: round window niche lies behind posteroinferior quadrant) |
| `otos/ear/findings.json` | `landmarks[quadrant_pi].note` (en + hi) | Did not mention the round window niche | Added that the **round window niche** lies deep to the posteroinferior quadrant | Middle-ear projection anatomy (`mednexus.org` search result) |
| `otos/hearing/cases.json` | `cases[bilateral-conductive-masking-dilemma].why` (en + hi) | Said non-test masking needed `(over 55 dB EM, plus occlusion effect at low frequencies)`; Hindi omitted the occlusion phrase | Clarified `(55 dB EM, before any safety margin; the occlusion effect is absent or reduced when the non-test ear has a conductive loss)` in both English and Hindi | BSA Pure-Tone Audiometry 2018 & conductive-loss occlusion physiology (`audsim.com` / `thebsa.org.uk`) |

## Summary of checks by file

- `otos/hearing/cases.json`: Verified WHO 2021 better-ear 4-frequency PTA arithmetic (`presbycusis`: R = 36.25 dB HL, moderate), AAO-HNS 2019 SSNHL definition and 1 mg/kg/day (max 60 mg) steroid / 14-day window (`kb/clinical-protocols/sudden-hearing-loss.json`), Barany 2015 Meniere criteria (20 min to 12 h), Carhart notch (`otosclerosis`), Jerger rollover index `>=0.45` (PAL PB-50), false-negative Rinne (`mumps-dead-ear`), and masking dilemma arithmetic (`55 > 45`). One wording fix applied for occlusion effect in conductive non-test ear.
- `otos/vertigo/cases.json` and `otos/vertigo/manoeuvres.json`: Checked Dix-Hallpike, supine roll, Epley (R/L), Semont (R/L), Gufoni geotropic (R/L), Gufoni apogeotropic (R/L), barbecue roll (R/L), head impulse test, bow-and-lean in `v-14` (`hc-apo-R`: bow beats left, lean beats right; Choung 2006), RALP coupling in `v-15` (`ac-canal-R`: stronger on left Dix-Hallpike, downbeat + torsion to right), AICA false-positive peripheral HIT (`v-17`), resolved TIA immediate aspirin 300 mg before imaging (NICE NG128), and drug doses against `kb/clinical-protocols/bppv-vertigo.json`, `acute-vertigo-and-vestibular-neuritis.json`, and `meniere-disease.json`. No clear factual error found.
- `otos/ear/findings.json`: Verified clock positions on right ear (`cone_of_light` 5, `malleus_handle`/`malleus_lateral_process` 1, `pars_flaccida` 12, `incus_stapes` 10.2, `schwartze_sign` 4.2 anteroinferior, `glomus_tympanicum` 5.5, `grommet_in_place` 4.5). Fixed round window niche vs oval window quadrant attribution.
- `otos/scope/content.json`: Verified nasal pass anatomy, red flags, vocal cord palsy mechanics, and orientation statements. `normal_larynx`, `left_rln_palsy`, and `right_rln_palsy` only state `patient's right is on viewer's left`, which is true for both `mirror` and unmirrored `camera` views, so they were left unchanged. Fixed `lx_glottis_rest`.
- `otos/drill/*.json`: All 7 drills passed structural checks (unique stage IDs, valid `next` targets, valid `src` indices, exactly 1 `correct: true` per stage, Devanagari Hindi present, zero em/en dashes). Clinical sequences and doses matched repo protocols and guidelines (NCPC button battery honey 10 mL q10min max 6 for age >=12 months / sucralfate 1 g = 10 mL q10min max 3 within 12 h; RCH Melbourne 2024 croup dexamethasone 0.15 mg/kg or 0.6 mg/kg max 12 mg, adrenaline 5 mL 1:1000, 3 h observation; DAS 2015/2020; NTSP 2012 tracheostomy algorithm; AAO-HNSF 2020 epistaxis + NoPAC 2021; AAO-HNSF 2019 SSNHL; NPTA 2007 + Casey et al. 2026 paediatric PTH TXA protocols). No edits made.

## Needs an ENT surgeon

1. **Local clinic scope orientation setting (`otos/scope/content.json`, `docs/otos/rules-scope.md`).** Confirm whether target Indian ENT clinics display flexible/rigid 70-degree nasendoscopy unmirrored (anterior at bottom, R on viewer's left) or digitally flipped to match a laryngeal mirror (anterior at top, R on viewer's left), and whether learner cards should label which convention is drawn.
2. **Rigid 70-degree transoral telescope optics (`docs/otos/rules-scope.md`).** Verify which optical model(s) trainees use locally, because built-in reversing prisms vary by manufacturer (some match the mirror view, others match the flexible camera view).
3. **Visual renderer placement of `herpes_zoster_oticus` vesicles (`otos/ear/findings.json`).** The text correctly states vesicles are in the conchal bowl and outer canal, while `draw.mass` plots a schematic marker at `clockR: 6.5, r: 0.88` on the drum rim because there is no separate conchal-bowl layer.
4. **Adult ECV normal range (`otos/hearing/cases.json` and `docs/otos/rules-hearing.md`).** Cases use `0.9 to 2.0 mL` (consistent with `rules-hearing.md`), whereas some BSA 226 Hz normative references cite `0.6 to 2.5 cm3` (or Margolis & Heller `0.63 to 1.46 mL`). Confirm which single normative table Otós wants across all cases and rules.
5. **Jerger rollover index threshold (`otos/hearing/cases.json`, `vestibular-schwannoma`).** The pearl cites `>=0.45` (correct for original PAL PB-50 lists); NU-6 lists commonly use `0.25 to 0.40`. Confirm whether to mention the word-list caveat.
6. **Adult supraglottitis IV ceftriaxone dose (`otos/drill/stridor.json`).** `stridor.json` specifies `IV ceftriaxone 2 g daily`; `surgx/protocols/ent-stridor-airway.json` does not state a specific antibiotic dose. Confirm against local hospital antimicrobial policy.
7. **Bilateral vestibulopathy `timing` field (`otos/vertigo/cases.json`, `v-20`).** Clinically it is chronic continuous imbalance/oscillopsia rather than `spontaneous-episodic`; left unchanged to preserve the existing `timing` enum.
8. **Remaining items already listed under Verify in `docs/otos/rules-scope.md`** (exact textbook mm/cm measurements in Dhingra 8e / Scott-Brown 8e, paediatric scope diameters, decontamination wording).

## Validation and tests

All 12 JSON files parsed cleanly with zero em dashes (`\u2014`) or en dashes (`\u2013`), and `docs/otos/rules-scope.md` also has zero em/en dashes.

```text
node --test test/otos-hearing.test.mjs test/otos-vertigo.test.mjs test/otos-scope.test.mjs
tests 30
suites 0
pass 30
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 82.735083
```
