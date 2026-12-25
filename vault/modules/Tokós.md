---
tags: [module, education, obgyn]
status: built 2026-09-29, ON for all during testing (owner decision 2026-09-29); content ai_drafted pending obstetrician review in the Review Desk
flag: smd_tokos (client, def:true, "0" or ?tokos=0 hides it)
---
# Tokós

**Tokós 2.0 (2026-09-29, branch `feat/tokos2-engine`):** Tokós now runs on the [[Specialty Engine]] as its first host:
Obstetrics and Gynaecology (EN/HI), Learn and Test tabs (first-run choice, then the last tab), Today's plan, progress,
question bank, calculators, drills, Explore and notes as their content lands. `tokos.js` is the host config;
`tokos-ctg.js` is the CTG clinic plugin (the pure checklist and key logic, `window.TOKOS_CTG`, used by the Review Desk and
`scripts/apply-reviews.mjs`); `tokos-core.js`, `tokos-data.js` and `tokos-stage.js` are gone. Lazy loading: the app loads
only `tokos-loader.js` at boot (`window.TOKOS` is a stand-in with the same surface; `TOKOS_LOADER.load()`); the first open
injects `specialty*.{js,css}`, `tokos.css`, `tokos.js`, `tokos-calipers.js`, `tokos-ctg.js` at `?v=tok8`, then the ordered
model list in `tokos/models.json` (`tokos-models/<id>.js`; `build-www.sh` copies `tokos-models/`). Learn content goes in
`tokos/learn/units/*.json`, `lessons/`, `media/credits-<unit>.json`; `node tools/tokos-learn-index.mjs` builds
`index.json`, `glossary.json` and `media/credits.json` (checked by `test/tokos-learn-content.test.mjs`) and
`docs/tokos/competency-coverage.md` (NMC OG codes taught; 131 of 142 at integration).

**Clinic tab (2026-12-17, `tokos-clinic.js`, `tokos-clinic.css`, `tokos/clinic.json`):** owner asked for Tokós to serve
clinical use as well as teaching ("rather than just learning type now"). A third hub tab, Clinic, beside Learn and Test
(also offered on the first-run screen; the last tab is remembered). One bedside screen: search across everything; four
emergency cards (PPH, eclampsia and severe hypertension, shoulder dystocia, cord prolapse) with numbered steps, drug cards
with cautions, a "Practise the drill" button and a Reference list; a dating line (GA today and EDD from the LMP, LMP plus
280 days); seven quick reference tables (antenatal contacts, GDM, hypertension, aspirin, vaccines, emergency contraception,
infertility work-up); the calculators grouped Pregnancy / Labour and birth / Acute care / Gynaecology; the bedside
explorers. Every value in `clinic.json` names the guideline it was checked against on 2026-12-17 (WHO/FIGO/ICM PPH 2025,
ICMR PPH STW Dec 2025, RCOG GTG 52 and 50, FOGSI HDP 2019, NICE NG133, NHS Scotland shoulder dystocia Feb 2026, WHO ANC
2016, MoHFW GDM 2018, ADA Standards 2026 s15, CDC vaccines 2025, CDC US SPR 2024, ASRM 2026). Left out because the current
guideline text could not be read: GBS intrapartum prophylaxis, BPP scoring and liquor (AFI/SVP) cut-offs, ACOG acute
severe-hypertension doses, India's Td schedule (added on 2026-12-18), Doppler/MCA-PSV/biometry tables. Clinical text stays English (a Hindi
note says why); chrome is bilingual. Kill switch `smd_tokos_clinic = "0"` or `?tokosclinic=0` (the hub falls back to
Test). `test/tokos-clinic.test.mjs` fails any value without a reference, any link to a missing calculator, drill or
explorer, an em dash or the word "source"; `test/run-tokos-ui.mjs` drives the tab at 390 px. Loader token `tok22`.
**Clinic, second round (2026-12-18):** owner: "Build the rest". Added an antenatal visit schedule (9 visits, first contact
to 41 weeks, windows in days from the LMP with no gaps; the dates box shows the visit due now and the list marks it), a
tickable every-visit checklist (ticks are never saved), contraception by condition (all six US MEC 2024 methods for one
condition, from `tool-mec.js`'s new `matrix()`; no new values), a maternal cardiac arrest card (RCUK 2025, linked to the
collapse drill), quick references for preterm birth (WHO 2022 antenatal corticosteroids, NICE NG25 magnesium for
neuroprotection, linked to the steroids drill), supplements and anti-D (FOGSI 2023) and Td in pregnancy (MoHFW Td
operational guidelines; FOGSI 2023 for Tdap), a by-problem list that only links to the app's own cards, calculators,
drills and explorers, and copy buttons on every dose. Checked 2026-12-18 against NICE NG201 and NG25, FOGSI-ICOG 2023
routine antenatal care, WHO 2022 corticosteroids, RCUK 2025 special circumstances and the MoHFW Td guidelines. India's Td
schedule is now in. Still left out (no readable current guideline): GBS intrapartum prophylaxis, BPP and AFI/SVP
cut-offs, ACOG acute severe-hypertension doses, Doppler/MCA-PSV/biometry tables, IVF dating (ACOG CO 700 not reachable),
Robson groups (WHO manual not reachable), TSH ranges in pregnancy, NICE NG229 CTG, fullPIERS and sFlt-1/PlGF. Second kill
switch for the newer parts only: `smd_tokos_clinic_more = "0"` or `?tokosmore=0`.
Same change: every Tokós and engine heading that said "Sources" now says "Reference"; the Wikipedia lines were removed
from the EDD and Bishop calculators. The carboprost line in the PPH drill (every 20 minutes, up to 8 doses) matches ICMR
Dec 2025 and is correct.

**Clinic, third round (2026-12-18):** owner: build everything left in one run and reuse what StewardMD already has.
Nothing new was built where the app already had it; Tokós now links to it: 15 calculators (`MEDCALC.open`, e.g. CRL,
EPDS, AFI, BPP, partograph, CTG, Robson, shock index, O-RADS, Bethesda, Ferriman-Gallwey, Ballard), the O&G specialty kit
and its WHO Labour Care Guide tool (`SMD_KITS`), the O&G infection and emergency pathways (`SMD_WS.openSpecialty`, new,
opens a syndrome directly), clinical protocols (`SMD_KBPROTO`), neonatal tools (`SMD_NEO_HUB`, only when `smd_neo` is on)
and the drug database. A pregnancy and breastfeeding drug finder searches the app's drug database (`MEDAPI` with the
offline database as fallback, merged and deduplicated) and shows each drug's class, pregnancy and breastfeeding text and
its https references, with "Open the full drug page" (`MEDDB.openComposition`); 31 common pregnancy drugs as chips, all in
the bundled database. Back from a drug returns to where it was opened. html class `tcl-lift` raises the calculator,
protocol and kit overlays above Tokós while one is open. New quick references: PID, vaginitis, STI treatment (CDC STI
2021), asymptomatic bacteriuria (IDSA 2019), GBS (ACOG CO 797, CDC), VTE risk (RCOG 37a via NHS GGC 580), FGR (Delphi 2016,
ISUOG 2020), FIGO 2018 cervix staging, postnatal care (WHO 2022), thyroid in pregnancy (ATA 2017) and menopause hormone
therapy (NAMS 2022). The by-problem list grew to 27 problems with links of every kind. Patient board: up to 30 entries of
a 12-character label, optional LMP and an 80-character note, kept in `localStorage` key `smd_tokos_board` on this phone
only, never synced, each removed 48 hours after it was added; shows GA, EDD and the visit due. Review workflow: every
Clinic card has a Review Desk item (`clinic-em-*`, `clinic-ref-*`, `clinic-antenatal`, `clinic-nav`); a card marked
reviewed shows "Reviewed by {name}" instead of the checked date, once a named reviewer signs off. Kill switches:
`smd_tokos_clinic_wide = "0"` / `?tokoswide=0` (links, drug finder, board, new cards) and `smd_tokos_board = "0"` /
`?tokosboard=0` (board only). Recovery branch `recovery/pre-tokos-all`. Still open: RCOG BMI-band points in the VTE
score, ACOG acute severe-hypertension doses, NICE NG229 CTG and NICHD categories, NICE NG235 oxytocin regimen, NICE NG23
MHT specifics, trimester-specific lab ranges, Doppler centiles, BPP and AFI cut-offs in a card (the calculators exist),
IVF dating, fullPIERS, sFlt-1/PlGF, a WHO MEC 2015 mode, the named reviewer's sign-off and a native home-screen widget.

**Clinic, fourth round (2026-12-18, kill switch `smd_tokos_clinic_x = "0"` / `?tokosx=0`, needs the wide round on):**
items marked `"x": true` in clinic.json. Seven more emergency cards (uterine rupture, amniotic fluid embolism, sepsis
bundle SMFM 67, abruption, praevia bleeding, fetal compromise with intrauterine resuscitation NICE NG229, newborn life
support AHA NRP 2025), each with links to related cards (`related`). A red Emergency button opens every emergency on a
dark screen; emergency cards are always dark and carry one event timer (memory only, keeps running across the cards,
marks, screen wake lock while it runs). Decision trees (`trees`: early pregnancy bleeding, pelvic pain, discharge, AUB,
postmenopausal bleeding, amenorrhoea): each node is `{q, opts: [[label, next]]}` or an outcome `"@id": {out, refs, links}`;
validate() checks that every answer leads to a node, every node is reachable and every outcome has its reference. Quick
cards for FIGO endometrium 2023, ovary 2014 and vulva 2021 staging, NICE NG12 cancer referral, PMB, AUB workup, early
pregnancy (NICE NG126), abortion regimens (WHO 2022), MTP Act 2021, twins (NICE NG137), praevia and accreta planning,
mastitis (ABM 36), postpartum contraception (US MEC 2024), PCOS (2023 guideline) and semen analysis (WHO 2021). A library
of the app's own O&G protocols and pathways (`library`). On-device only: favourites (`smd_tokos_favs`), a note per card
(`smd_tokos_notes`) and your own protocol cards (`smd_tokos_mine`, up to 40, never synced). Share (Capacitor Share, then
Web Share, then copy) and print on every card; a contraction timer (memory only); the search hands drug words to the drug
finder. Every emergency, quick card and tree links the Learn lessons behind it (`learn`, lesson ids checked against
`tokos/learn/index.json`, opened with the Learn `lesson` action). Every card toolbar has a red Emergency button. The
aspirin card has a tick-box checker (`check`: groups with `need`, NICE NG133; ticks are never stored). A WHO 2021
cervical screening card. Review Desk adds `clinic-tree-*`. Recovery branch `recovery/pre-tokos-x`. Left out: lochia day ranges, the
letrozole ovulation-induction dose, the RCOG GTG 27a window for complicated praevia, amenorrhoea test cut-offs and the
newborn volume dose.

**Emergency cards (2026-12-25):** the Clinic home no longer lists them; the red Emergency button does. The home still holds
them in a hidden section (`data-find`), because the search filters what is on the home: with nothing typed they stay hidden,
and a search shows the ones that match. With `smd_tokos_clinic_x = "0"` there is no button, so they are listed on the home.

**Clinic, fifth round (2026-12-18, kill switch `smd_tokos_clinic_y = "0"` / `?tokosy=0`, needs the fourth round on):**
items marked `"y": true` in clinic.json, built from Manoj's answers to the twelve open questions, each value read in the
primary guideline first. Severe BP first hour (ACOG CO 767) with the FOGSI 2026 differences folded under it (`note`:
title, rows, refs); CTG cards in the NICE NG229 (updated 12 Nov 2025) and ACOG CPG 10 (Oct 2025) systems beside the FIGO
2015 calculator, never merged; low-dose oxytocin (NICE NG235 titration, ACOG PB 107 low dose, UK SmPC maximum 20 mU/min);
lab values in pregnancy (Abbassi-Ghanavati platelets and creatinine as reference intervals, FOGSI 2026 act-now values
apart, TSH from the lab's own range); a Doppler reading card (FMF 2019 rules, no centile table); BPP actions (ACOG PB 229);
IVF dating (ACOG CO 700). Calculators on cards (`calc.kind`: fullpiers, sflt, ivf, oxy; pure functions exported as
`fullpiers`, `sflt`, `ivfDue`, `oxyRate`): fullPIERS (Lancet 2011 equation), sFlt-1/PlGF interpreted for Roche Elecsys only
(NICE cut-offs 33/85/110, prediction 38), IVF due date (+261 day 5, +263 day 3), oxytocin pump rate. Quick cards can carry
`links`; problems can carry `ylinks`. Updated to the newer guideline: VTE card to the RCOG 37a position statement (BMI 50 or
more scores 4, surgery, infection and immobility 4, new enoxaparin bands); eclampsia and aspirin to FOGSI 2026 (3rd
edition); MHT with the Indian Menopause Society first; WHO MEC 6th edition (Nov 2025) named on postpartum contraception.
Recovery branch `recovery/pre-tokos-y`. Left out: a Doppler centile calculator (FMF 2019 equations not readable), the WHO
MEC 6th edition matrix (not extracted), trimester ranges other than platelets and creatinine, an "adequate at 12 mU/min" line.

**Integrated 2026-09-30 (branch `feat/tokos2`):** 40 units / 227 lessons, 9,196-question bank, 13 calculators, 6 drills,
labour room simulator (`tokos-sim-labour.js`), 6 explorers (`tokos-explore-ui.js`), CTG + fetal planes + HC biometry
clinics (`tokos-clinic-us.js`), and an "OSCE and viva stations" entry that calls `CLINIX.openDeep("tokos-osce")`. The loader
also injects those three UI files. Lessons can carry `review: {status, verify: [...]}` (claims written without the source
open; `SPECIALTY_DATA.reviewStatus()` reads either form); `deeper.text` renders on the lesson finish screen.
**Review Desk (Tokós tab):** besides the CTG cases and text blocks, one item per unit (verify-first units at the top), bank
topic (flagged keys), drill, the labour room, calculator, explorer and ultrasound clinic. `scripts/apply-reviews.mjs`
approves each in its own file (lessons, `tokos/drill/*.json` + rebuild, model `review:` line, deck `review`) and records
every approval in `tokos/reviews.json`, which the desk reads for status. The sections below describe the CTG clinic.

OBGYN CTG reading trainer. A learner reads a real intrapartum CTG strip (last 30 minutes, calipers and zoom on
the inline trace), works a FIGO checklist, then sees the reveal: the rule-based FIGO category, the real outcome
(pH, base deficit, Apgar) as a separate block, and a rationale per answer. FSRS-6 spaced repetition and the zoom
stage are copied from [[Ophthalmós]].

- **Status (2026-09-29):** built on branch `feat/tokos`. ON for all users while the app is in testing (owner
  decision 2026-09-29), content `ai_drafted`, pending obstetrician review in the Review Desk (Tokós tab). 12 real traces from CTU-UHB (ODC-BY 1.0, credits in
  `tokos/media/credits.json`). Every screen carries the "To be verified, draft" footer (`.tok-draft`).
- **Entry points:** Home tile `tokos` · `TOKOS.open()` · `TOKOS.openCase(id)` (Review Desk "Read it": opens straight
  into one case, same kill switch and Resident trial gate) · overlay `#smdTokos.tok-root` · `TOKOS.back()` is called
  from `swipe-back.js` (canGoBack and goBack) and by the module's own Escape handler.
- **Flag + default:** `smd_tokos`, client, default **ON** (owner decision 2026-09-29, the app is in testing). Kill
  switch `localStorage.smd_tokos = "0"` or `?tokos=0` for the current load. Gating is inline in `home.js`
  `eligible()` (`!== "0"`), same as `atlas` and `ophthalmos`; the tile has no `defOn: false`, so it shows on Home by
  default. With the kill switch set the tile does not render, and `ACT.tokos` (the one door for the tile,
  `stewardmd://tokos` and the MaiK tool chip) is a quiet no-op, decided by the same `eligible()`. `TOKOS.openCase`
  repeats the same check in `tokos.js`.
- **Files:** `tokos-core.js` (FSRS-6, sessions), `tokos-data.js` (levels, trial, persistence `smd_tokos_v1` and
  `smd_tokos_prefs`, FIGO checklist, grading), `tokos-stage.js` (zoom), `tokos-calipers.js` (bpm and time
  calipers in viewBox units), `tokos.js` (shell, screens), `tokos.css`. Load tags in `index.html` at `?v=tok3`.
- **Data:** `tokos/tracks.json`, `tokos/decks/ctg.json`, `tokos/rationale.json` (en and hi),
  `tokos/media/ctg/*.svg`, `tokos/media/credits.json`. `scripts/build-www.sh` copies the whole `tokos/`
  directory. `tools/tokos-ctg-prep.mjs` and `docs/tokos/` are authoring only and do not ship; `functions/_middleware.js`
  404s `/tools/` and `/docs/` on every host.
- **Levels:** MBBS (free) gets a 5 question checklist: contractions, baseline, variability, decelerations, FIGO
  category. Resident (Pro, one free trial per feature, `clinic.ctg`) adds the FIGO action, and the deceleration
  type only where an obstetrician confirmed it (`case.review.decelType`). The trial gate runs before any fetch.
- **Tests:** `test/tokos-*.test.mjs` (core, data, stage, calipers, content, wiring), `test/run-tokos-ui.mjs`
  (module UI), `test/run-tokos-app-ui.mjs` (real app: tile shows and opens by default, hub shows the CTG clinic, back
  returns home; Review Desk Tokós tab lists the items and Read it opens a case; `smd_tokos="0"` and `?tokos=0` hide
  the tile and block every entry; no uncaught errors). Review Desk and apply tests for Tokós are in
  `test/kit-tools-docs.test.mjs`.

## Rule-based labels

Computed in `tools/tokos-ctg-prep.mjs` over the last 60 minutes of each record (the strip shows the last 30):
FIGO category, baseline class, variability class, deceleration subtype, acidosis class, tachysystole flag, signal
quality. Each case shows "Rule-based, pending obstetrician review" until its review is complete
(`TOKOS_DATA.reviewComplete`: `case.review.complete === true`). Learners are graded on
deceleration subtype only where `case.review.decelType` exists. Tachysystole is a separate flag and never raises
the FIGO category. Numerals (pH, bpm, seconds, kPa, mmol/L, Apgar) stay plain ASCII digits in Hindi.

Guideline values (FIGO 2015 classification table, change only with the guideline): prolonged deceleration over
3 min (`PROLONGED_SEC` 180), pathological over 5 min (`PATH_DECEL_SEC` 300), reduced variability pathological over
50 min (`RED_VAR_PATH_MIN`), increased variability over 30 min (`INC_VAR_PATH_MIN`), baseline bands, severe
bradycardia below 100 bpm.

Tokós choices (an obstetrician may change): `UC_PROMINENCE` 15 and `UC_MIN_SEC` 30 (contraction detection,
relative to resting tone), `DECEL_DROP` 15, `DECEL_MIN_SEC` 15, `QUALITY_SUBOPTIMAL_PCT` 30, `FHR_MIN` 50 and
`FHR_MAX` 210 (artefact bounds), `WINDOW_MIN` 60, `STRIP_MIN` 30, and the 5th to 95th percentile variability
range (max minus min over-called increased variability on real records).

## Reviewer workflow

1. The obstetrician opens Review Desk (Home > Add Tool > Review content), Tokós tab. Items: one per case
   (`case-<id>`, "Tokós CTG case <id>": the suggested FIGO category, baseline, variability, decelerations with
   suggested subtypes, contractions, acidosis class and the signal quality note, `case.qualityNote`), and three text
   blocks: `rationale` (the 14 teaching points in `tokos/rationale.json`), `checklist` (`tokos.js` `L10N.*.opts`,
   including the FIGO next-step strings) and `calipers` (`tokos-calipers.js` `WORDS`). "Read it" opens a case in
   Tokós (`TOKOS.openCase`) and shows a text block inline.
2. Approve, Approve after minor edits, or Needs changes, with comments; export (or Send to StewardMD).
3. The owner runs `node scripts/apply-reviews.mjs <file.json>`. Approve on a case sets its `review` in
   `tokos/decks/ctg.json` to `{ by: "<name>, Reg. No. <n>", date, uc, baselineClass, variability, decels, figo,
   decelType (only when every deceleration has the same suggested subtype), acidosis, complete: true }`
   (`TOKOS_DATA.suggestedReview`), so `truthFor` grades against it and the banner drops. ctg.json is rewritten with
   `JSON.stringify(deck, null, 1)`, the form the prep tool writes; the script refuses if the file is not in that form.
   Approve on a text block sets `review` / `reviewChecklist` / `reviewCalipers` in `tokos/rationale.json` to
   `reviewed`. Approve-minor and Needs changes go to `vault/handoff/review-feedback.md`; a corrected label is then
   set by hand in the case's `review` (every graded field is overridable, see `truthFor`).
4. Review state shown in the desk comes from the content: a case is reviewed when `review.complete === true`, a text
   block when its review object in `rationale.json` says `reviewed`.
5. `docs/tokos/review-queue.md` stays as the pipeline notes (field reference, suggested labels, quality notes, the
   hand-maintained pipeline check). Regenerate its header with `node tools/tokos-ctg-prep.mjs --queue-only` (reads
   `case.qualityNote` from the deck; the full run writes it).

## Review gate

Tokós is ON for all during testing, but its labels stay rule-based until approved in the Review Desk: every case shows
"Rule-based, pending obstetrician review" until its `review.complete === true`, and every screen keeps the "To be
verified, draft" footer. Known content issues a reviewer should settle:

- 1495: the strip shows bradycardia (last third at 70 to 90 bpm; strip baseline 125 against the 60 min
  baseline 155) while the key is "suspicious".
- 1031 and 1020: keyed normal while the rule counts short "variable" dips (9 and 4 of them, 15 to 92 s long).
- 1035 and 1036: 1035 is keyed normal with FHR at 180 to 200 bpm from 13 min; 1036 has 359 samples above
  180 bpm in the last 5 min. Either may be artefact.
- Features and keys are computed on the last 60 min while the learner sees the last 30 min, so a key can rest
  on events that are not on screen.

## Clinical review pass (2026-10-02)

Eight read-only reviewers (calculators, drills/labour/CTG, explorers, four lesson groups, realistic images) checked
the whole module against Williams 26e, DC Dutta, RCOG, NICE, FIGO, WHO, ACOG, MoHFW and FOGSI. Every critical and
major finding was fixed and checked by an independent verifier. Key changes:

- Lessons: FIGO 2018 cervix stage boundaries; NRP (compressions only below 60 after 30 s of good ventilation);
  transverse lie signs; anti-D 50 mcg to 12 weeks, 300 mcg after; HRT quiz with one right answer; PPROM expectant
  care 34 to 37 weeks (NICE/RCOG) beside FOGSI/ACOG; AUB-C for anticoagulants; reduced movements means come in now.
  MoHFW 2010 teaching is kept where it is the Indian standard, with the current standard named beside it.
- Calculators: EDD keeps the LMP date when ACOG says keep it; MgSO4 gives calcium only for respiratory depression
  (RR below 12), otherwise withhold and recheck; reflex is a required select; Bishop bands follow NICE NG207;
  Bishop and BSH anti-D no longer fail on the app's empty fields; parseNum reads "1,500" as 1500.
- Drills: scoring times each step on its own clock (`spentSec`); labour sim does not penalise caesarean at
  obstruction, flags caesarean or vacuum for a suspicious CTG, flags vacuum without indication, grades neglected
  obstruction as harm; PPH drill teaches uterine massage. CTG prep: repetitive late decelerations rule, classify
  on the exact baseline, prolonged is over 180 s. No deck key changed (verified against PhysioNet records).
- Engine: quiz options show in a stable shuffled order per lesson and question (`optOrder` in specialty-learn.js);
  `data-k` keeps the file index and digit keys follow the screen. Keys were 85% in positions A/B before.
- Realistic images: 9 of 45 rejected as anatomically wrong and reverted to their SVG diagrams (gy1-blood-ureter,
  ob3-mechanism, ob3-pelvis-head, ob10-instrumental, ob10-episiotomy, ob8-preterm-what, gy8-sterilisation,
  gy4-pid, gy6-pop-types); 36 remain. SVG fixes: episiotomy cut mirrored to the woman's right, PID liver moved to
  her right, tubal occlusion marks moved to the isthmus. These 9 can come back only as corrected regenerations.
- Doses in drills are pinned to `kb/clinical-protocols` (ICMR PPH, FOGSI HDP); lessons name ICMR/FOGSI figures and
  the WHO alternative beside them.

Owner items from this pass (unverified sources, Tokós thresholds, wording choices) are in the PR description.

## Known limits

- No tachysystole or reduced-variability case exists in the dataset pool; archetypes filled by 1097, 1022, 1033.
- `FIELD_OK` in the prep tool is empty: the 0/1 codings of Diabetes, Hypertension, Preeclampsia, Pyrexia,
  Meconium and Induced are unconfirmed, so no risk chips or induced line show until confirmed.
- Units: the sources do not state them for pCO2 and BDecf. The app shows kPa and mmol/L; confirm.
- Case 1035 is labelled normal but FHR sits at 180 to 200 bpm from 13 min with dropouts; may be artefact or a real
  tachycardia episode. 1036, 1048 and 1033 have similar artefact or noisy contraction notes in the queue.
- Vignettes use only fields present in the CTU-UHB header; never cervical dilation, oxytocin or maternal vitals.

## Review items

- Hindi strings in `tokos.js` and `tokos/rationale.json` need a Hindi reviewer.
- FIGO 2015: Ayres-de-Campos D, Spong CY, Chandraharan E, FIGO Intrapartum Fetal Monitoring Expert Consensus
  Panel, "FIGO consensus guidelines on intrapartum fetal monitoring: Cardiotocography", Int J Gynaecol Obstet
  2015;131(1):13-24. Not verified against the source (publisher pages returned 403); confirm the thresholds above
  against its classification table.
- NICE NG229 "Fetal monitoring in labour": title and date (published 14 December 2022, last updated 25 March 2026)
  confirmed by web search. Section references are not verified; the app cites the guideline by name only.
- Acidosis class follows the Low criteria named in the plan; obstetrician to confirm.

## Roadmap (not built)

## Instruments

Added 2026-10-18 (`tokos-clinic-instruments.js` + `.css`, loaded by `tokos-loader.js` at `?v=tok12`): 29 obstetric and
gynaecological instruments in 6 groups from an owner-supplied practicals sheet (`tokos/decks/instruments.json`,
`tokos/media/instruments/in-01.webp` .. `in-29.webp`). Dual registration: "Instrument atlas" explorer (`host.registerExplorer`,
group filter, search by name/aka, 1/2/3 column responsive cards, zoom stage, detail with image above and text below,
Ask MaiK, prev/next) and "Instruments" spotter clinic (`host.registerClinic`, id `instruments`, FSRS-6, MBBS 4 options,
Resident 6 options with 2-step use matching; same-group distractor preference, deterministic). Images come from the owner's own
department's practicals sheet; the owner holds the rights (confirmed 2026-12-13). Clinical text `ai_drafted` pending obstetrician review
(`docs/tokos/instruments-review.md`).

## Gotchas

- Tokós lives natively in StewardMD (not a synced repo). Edit the files here.
- The FSRS and zoom engine are the [[Specialty Engine]]'s (the 1.0 duplicate is gone; decision 2026-09-29).
- Inline trace SVGs emit classes only, no `<style>`; an inline style element would restyle the app.
- Browser harnesses reuse any server already on their default port (8993, 8996, 8997), which may serve another
  worktree. Run them with a free `PORT=` so they test this checkout.
