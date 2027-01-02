---
tags: [module, clinical]
status: live
flag: mixed
---
# ICU

The ICU flagship workstation (`icu.js`, single dashboard). Multi-workspace nav, Trends, complaints+dx,
calculators, guided clinical workflow, imaging import, alerts, Lab Watch.

## Key files
- `icu.js` — the dashboard (INF/ICU merged; `INF.openDashboard` aliased to `ICU.open`)
- `clinical-vocab.js` (`SMD_VOCAB`) — reusable engine-safe finding vocab (documentation-only chips)
- unit registry: `UNIT_REGISTRY`/`SMD_UNITS` + `fmtLab` + `unitSystem` pref
- collab: `icu-collab.js` (Firestore rounds/tasks/timeline/notifs) + `icu-crypto.js` (at-rest AES-256-GCM encryption for shared patient PHI) + `functions/_icu_crypto.js` + `functions/api/icu/[[path]].js` (`POST /api/icu/group-key`)

## Sub-features / branches
- Guided Clinical Workflow (findings→working dx→Deep Review) — LIVE, flag `smd_icu_dxflow`
- Ask MaiK about this patient — follow-up chat on top of Deep Review, flag `smd_icu_askmaik` (default ON).
  Entry points: Care Plan → Diagnosis (under Deep clinical review), Clinical Correlation card, Imaging/reports header.
  Reuses the home MaiK pipeline (`StewardRAG.buildPackage` → `SMD_AI.explainGrounded`); prompt = de-identified
  correlation context + the deep-review output + last 3 Q&A turns. Test: `test/run-icu-askmaik.mjs`.
- Swipe-to-remove on the unit board (ICU + Ward) — drag a patient card left (WhatsApp chat row) to
  reveal a red Remove action; tapping it opens a chooser: Discharge (opens the Discharge tab) ·
  Clear patient (removes now) · Cancel. The swipe alone never deletes. Solo → `rosterRemove`;
  group → `api.removePatient` (canInstruct-gated). Gesture: `swStart/swMove/swEnd` + `v2SwipeRow`
  in `icu.js`, axis-locked so vertical scroll still wins. Test: `test/run-icu-swipe-remove.mjs`.
- Discharge Creator · **Draft with MaiK** — flag `smd_icu_dischargeai` (default ON, rides
  `smd_icu_askmaik`; `?icudisai=0` kills it). Drafts FOUR narrative sections only — hospital course,
  condition at discharge, follow-up, advice — plus a non-inserted "Guideline basis" panel. Reuses the
  Ask MaiK pipeline (`StewardRAG.buildPackage` → `SMD_AI.explainGrounded`) on the de-identified
  context. **Never drafts medications, the final diagnosis, or pending results**, and writes nothing
  until the clinician ticks a section and presses Insert. `disAiParse` is heading-tolerant (`##`,
  `**bold**`, `3. Numbered:`); unplaceable output is kept in `_rest`, never dropped. The review sheet
  reuses the one modal, so field values are captured first and restored on Insert AND Cancel.
  Test: `test/run-icu-discharge-ai.mjs`. See [[Decisions]] (2026-08-22).
- Patient details / Case sheet capture — Snapshot step (2026-09-07): photograph a case sheet,
  admission note, ID band or EMR/EHR screen → name, age, sex, weight/height, MRN, hospital, bed,
  doctor, dept, allergies, presenting complaints, past history / comorbidities, working diagnosis,
  code status. Own vision schema `VISION_SYS.patient` (`functions/api/ai/[[path]].js`) + on-device
  fallback regex extraction (`parseFieldsOnDevice` kind `"patient"` in `reasoning.js`, covers the
  labelled fields only — free text like complaints/past history needs AI Vision). Does NOT reuse the
  numeric-only `openImportReview` sheet — identity/history text gets its own review
  (`openPatientReview`/`savePatientCapture`), always showing the full Patient-details field set
  (blank where nothing was read) so the clinician fills any gap, and applies via the existing
  `ingestPatient()` (never blanks a field the capture didn't return). `STATE.patient.pastHistory` is
  a new field (also in the manual "Patient details" form, `buildSummary`/`buildSBAR`, and the MaiK/
  Deep-Review evidence pack `correlationEvidence()`). Test hooks: `ICU._patientReview`,
  `ICU._savePatientCapture`. Test: `test/run-icu-patient-capture.mjs`.
- Private Device OCR (2026-09-14): `SMD_IMAGE_ENGINE.process({image, original, kind})`. `image` is the
  900px/q0.6 JPEG that exists to cut cloud image tokens and goes to AI Vision only; `original` is the
  uncompressed capture and is what Apple Vision reads (free per pixel; at 900px it missed "(98)" MAP on
  an MP40). Numeric kinds run Vision with `languageCorrection:false`. `parseFieldsOnDevice(text, kind,
  boxes)` pairs labels with the TALLEST nearby numeric box (alarm limits are small), never computes
  MAP, and has one column rule each for SpO2 and RR when Vision drops their small labels. Fixtures =
  real Vision observations: `test/fixtures/mp40-vision-*.json`; test `test/icu-ocr-monitor-boxes.test.mjs`.
  Gotcha: the "Recognized: ..." status line shows `lines.slice(0, 8)`; it is not the OCR's full output.
  See [[Decisions]] (2026-09-14).
- Monitor parser v2 (2026-09-14, `icu-monitor-parser.js`, `window.SMD_ICU_MONITOR`): scored candidates
  over the 2-D observation graph with colour (sampled from the original on a canvas) and relational
  layout; per-field `AUTO_ACCEPTED` / `NEEDS_REVIEW` (value null + suggestion + reason) / `NOT_FOUND`.
  Only AUTO values fill the tabs; `readImageLocal` returns `r.monitor = {fields, review, layout, stats}`.
  Policy default STRICT (unlabeled → review); `localStorage.smd_icu_unlabeled_auto = "1"` relaxes.
  Debug: `localStorage.smd_icu_ocr_debug = "1"` → console evidence + overlay on the review sheet.
  AI Vision is offered only when a core vital needs review (`image-engine.js`), counters in
  `SMD_IMAGE_ENGINE.stats()`. Benchmark: `node bench/icu-monitor/run.mjs [--policy relaxed] [--ocr]`,
  report in `bench/icu-monitor/out/report.md`; device check `test/run-icu-ocr-device.mjs`.
  RR AUTO also requires the independent pixel digit check (`verifyDigits`, templates from
  `bench/icu-monitor/digit-templates.py`); without pixels (`px`) RR is always NEEDS_REVIEW.
  Bench `--verify none|hr,spo2,rr,pulse` changes the gated fields.
  Pass-3 rules (`FEATURES` in the parser, ablate with bench `--disable a,b`): Cyrillic/Greek look-alike
  label text, ECG = HR label, PAP never SBP/DBP/MAP, one source label per reading, left-adjacent alarm
  limit, MAP consistency check (`derivedMAP`, source CALCULATED, never fills MAP). Plain "IBP" and
  edge-clipped source labels never prove ART. Bench scorer counts a wrong pressure SOURCE as wrong.
  Gotcha: label changes can move `monitorRegion`, invalidating crop caches; run without --cached-only
  (and in foreground chunks on the 8 GB Mac: background runs get killed for low memory).
- Imaging import + correlation — Phase 1 shipped (`smd_icu_imaging`); phases 2–4 pending
- ICU v2 + collab — v2 is the only dashboard (`icuV2On()` always true). Group mode `smd_icu_groups` defaults ON in
  BOTH `icu.js` and `icu-collab.js` (only "0" = solo). Settings switch = `grpSetMode()`, in place, no reload
  (2026-10-28; it used to `location.reload()` the whole app). `grpStopAll()` is the one teardown for every shared-unit
  listener/timer. Test: `test/run-icu-grptoggle.mjs`.
- ICU collab at-rest encryption (2026-12-12, `secicu`, ships ON with no flag) — `icu-crypto.js` loads before `icu-collab.js` in `index.html` (and is copied into `www/` by `scripts/build-www.sh`). Shared patient PHI (`name`, `dx`, `bed`, `state`) is encrypted on-device with AES-256-GCM (`eg1:...`) using the per-group key from `POST /api/icu/group-key` (membership-gated, derived from `ICU_GROUP_KEY_SECRET`), failing closed on writes if the key is unavailable. Readers accept both encrypted and legacy plaintext docs; opening a group or patient safely migrates plaintext docs by writing `enc` first (confirming the write) before deleting plaintext fields (`FieldValue.delete()`), preserving `expiresAt` and `severity`. When a doc has BOTH `enc` and plaintext fields, plaintext is newest (an older-bundle device saved over a stale `enc`): readers show the plaintext values, and migration re-encrypts FROM the plaintext before stripping it (the old `enc` is never decrypted and trusted). `upsertPatient` on the new client encrypts first and sends only delete sentinels for `name`/`dx`/`bed`/`state`, never plaintext values. Deploy requirement: `ICU_GROUP_KEY_SECRET` must be set as a Cloudflare Pages secret. Tests: `test/icu-collab-encrypt.test.mjs`, `test/icu-crypto.test.mjs`, `test/run-icu-encrypt-ui.mjs`.
- Alert-safety fix — `fix/icu-alert-safety` committed NOT pushed
- Lab Watch — needs Google/Apple sign-in for 24/7

## Visual design system
All ICU styling is ONE place: `injectCSS()` in `icu.js` (tokens on `#icuRoot,.icu-modal,.icu-tour`,
v2 rules scoped under `#icuRoot.icu-v2`). Tokens: `--bg/--panel/--panel2/--border/--border-soft`,
`--ink/--ink2/--muted`, `--primary/--primary2/--primary3(+ -soft)`, `--ok/--warn/--danger(+ -soft)`,
radii `--r:12 / --r-sm:10 / --r-xs:8 / --r-pill`, `--sh` (1px hairline) + `--sh-lift`.
Rules of the system: hairlines separate (not shadows); status colour is reserved for status (a stable
bed tile is neutral); header chrome is FLAT `--primary2`, never a gradient; numbers use tabular
figures; selection is colour + weight, press is brightness. See [[Decisions]] (2026-08-22).
**UI floor (2026-10-29, impeccable / ui-ux-pro-max / no-slop-ui / antislop-ui pass; test `test/run-icu-ui-floor.mjs`):**
- `--fill` is the teal under white text; `--primary` is teal TEXT. Dark: text #4CC2B0, fill #1F7A6E (Refined Look
  split), set by `html body:is(.dark,.v3-dark) :is(#icuRoot,...)` so it outranks `redesign-system.css`, which maps
  `--primary` to the app-wide dark #2f9184 (4.0:1 as text, 3.9:1 under white). `--danger-fill` likewise for badges.
  Never colour text with `--primary2` (a dark fill in dark mode).
- Buttons are SOLID `--fill`, never a gradient.
- Every control is >= 46 CSS px (= 44pt after home.js's 0.95 small-phone shrink). Specific selectors that set their
  own `min-height` (tabs, chips, segments) must say 46px too, or they win over the floor.
- Type floor 11px; no tracked uppercase anywhere in `injectCSS()` (print styles excepted).
- Icons are drawn (`ico()`), never text glyphs: Rounds checkboxes are `.icu-rcb` + `ico("check")`, edit is `ico("edit")`.

**Overview layout C (default since 2026-10-29; `smd_icu_ov` = a | b | c, "0" = the previous Overview):** alerts open the
page as one hairline panel (`ovAlertsPanel`: severity as a word column, grouped by system, critical groups first), then
vitals, then the rest; on a tablet (>= 900px) two panes, clinical state left and plan right, with the 820px cap lifted.
Empty ventilator/ABG collapse to one "Add" line; scores waiting for data fold into one expandable line; Trends and Lab
Watch are plain rows; the Overview/Rounds sub-chips are hidden (both are top tabs). Composition lives in `renderBody`.
**No coloured stripes anywhere** (board cards, attention cards, alert rows, status bars, header counts): severity is a
coloured word, label or icon. Tiles colour only the abnormal value (no tinted fill; normal is ink). Section labels are
ink headings without icons; secondary card actions are teal text actions. Guarded by `test/run-icu-ui-floor.mjs`.

**Never `text-transform:uppercase` a clinical label.** Labels are authored in clinical case (pH, PaCO₂, SpO₂, FiO₂,
HCO₃⁻); uppercase turned them into "PH", "PACO₂", "SPO₂". Tile labels (`.icu-vc .vl`), board vital keys
(`.icu-v2-vk`) and header chips (`.icu-v2-mv-k`) are sentence/clinical case since 2026-10-28.
Floating buttons: camera `#icuSnap` and Lab Watch `#icuWatch` (48px icon button above it in v2); `#icuRoot.icu-has-fab`
gives `.icu-scroll` 150px bottom room so the last card clears both. The swipe "Remove" action is
`visibility:hidden` until a swipe starts (`.sw-on`), or it bleeds through each card's rounded corner as a red arc.

## Calculators
CAM-ICU was added 2026-09-19 (`calculators.js`, id `camicu`), the one ICU score the file lacked. It
is a SEQUENCE, not a sum: positive needs Feature 1 AND Feature 2 AND (3 OR 4), and at RASS −4/−5 the
result is **UTA (unable to assess), never negative** — reporting "no delirium" for a patient nobody
could assess is the false reassurance the instrument exists to prevent. Distinct from the general
CAM (`cam`, Neurology, Inouye 1990), which needs a patient who can be interviewed; both stay
reachable from `MEDCALC.find`. Test: `test/camicu.test.mjs`.

Scores panel suggestions (2026-12-27): besides the working-diagnosis chips from `CALC_LINKS.forText`, `renderScoresPanel` in icu.js now suggests `peep_decremental` whenever the ventilator PEEP is above 0 and `pim3` for a patient under 16. They are suggestions only, never auto-scored: PIM3 needs admission fields ICU state does not hold. ARDS diagnoses also suggest the PEEP trial; diabetes or hyperglycaemia suggests `basal_titration` in ward and diagnosis views only; icu.js filters it out because it is a ward protocol, not for IV insulin in ICU.

## Gotchas
- **iPad unit board is a grid (2026-11-04, `ipad-hospital.css`).** On `html.smd-tablet` at 700 px and wider the board's
  `.icu-v2-swipe` rows are grid items (2 columns portrait, 3 from 1100 px); every other child of `.icu-v2-board` spans the
  row. A new board child that should be full width needs nothing; one that should sit in the grid must be a `.icu-v2-swipe`.
  The patient workspace stays full screen (it is a task with its own tabs; Overview layout C is its two-pane iPad form).
- **Background repaints never run under a focused text field (2026-10-29).** `paint()` rebuilds `#icuRoot`, which
  replaces the field being typed in, so iOS closed the keyboard after one letter (and the round-note composer lost the
  text). Anything not caused by a tap goes through `paintPassive()`: the state subscriber, `paintLive`, the scroll
  flush, the task heartbeat and the `if (ICU.isOpen())` callbacks. It holds the repaint while `typingInRoot()` and
  lands it on `focusout` (`flushTypingPaint`) or on the next control tap (`onClick` blurs the field). New async code:
  call `paintPassive()`, not `paint()`. Test: `test/run-icu-typing-focus.mjs`.
- **Severity sorts use `rankOf(map, k)`, never `map[k] || 9`.** Critical's rank is 0 (falsy), so the old idiom sorted
  CRITICAL patients to the BOTTOM of the unit board (solo and group) and crit alerts below warnings. Fixed 2026-10-28;
  test `test/run-icu-board-order.mjs`.
- Chips feed the engine with NO rebaseline (icu.js only).
- SW-warmup flakiness in headless tests (warmup protocol).
- **Always read current vitals via `mergedVitals(_raw.vitals)`, never `latestVitals()`.**
  `ingestMonitor()` pushes a NEW ROW per save containing only the fields just entered/imported, so
  `latestVitals()` (newest-TIMESTAMP row only) drops any field not in that latest row — e.g. save
  Heart Rate, then separately save BP, and the HR tile goes blank even though the HR row is still
  in `_raw.vitals`. `mergedVitals()` forward-fills the newest non-null value per field across the
  whole series and was built for exactly this (see its header, "R1 C1") but was only wired into
  `recompute()`/`curMap()`/`shockIndex()`, not the display code. Fixed 2026-09-07 in
  `renderLiveStatus`, the Hemo tab, the Fluids tab, `liveSummaryLine`, `patientBanner`, and the
  import-review "current value" comparison (`openImportReview`/`openImportReviewAll`) — all six now
  use `mergedVitals`. **Second sweep (same day):** four more sites called `latestByTs(vitals)`
  DIRECTLY, bypassing `latestVitals()`, so the header chips (MAP/HR/SpO2/LACT), the unit-board
  card, and `v2Severity` (board colour + ranking) all blanked the same way; a critical SpO2 charted
  earlier dropped out of the acuity ranking after a BP-only save. Fixed in `v2Snapshot`,
  `buildSummary`, `dischargeDefaults`, `latestVitalsSummary` (Deep Review context). Only
  `v2LastObsTs` keeps `latestByTs` - it wants the newest TIMESTAMP, which is correct there.
  `icu-autoscores.js` already forward-fills (NEWS2 was never affected).
  Regression test: `test/run-icu-livestatus-merge.mjs`.
Deps: [[Scan-Meds and Drug Index]] · [[Medical Knowledge Base]] · [[FollowCare]] (discharge). See [[Roadmap]].

## PDF import through the Rust reader (2026-12-20)
`handleImportFile` / `snapPdf` read a PDF with `vendor/rust-pdf/rust-pdf.js` (`readForOcr`, up to 6 pages for
"all"): text pages go to `SMD_AI.readTextLocal` (on-device parser, no chooser, nothing uploaded), scan pages hand
their own JPEG to the engine chooser / OCR, anything else is drawn by pdf.js. `pdfjsImport` is the old whole-PDF
path and the fallback (Rust off: `smd_rust_pdf=0`, missing or failed). Text-only PDFs get their review thumbnail
drawn after the sheet opens (`addPdfThumbLater`). See Decisions 2026-12-20.

See also [[Accessories]] (added 2026-12-27) for the Watch, AirPods, Pencil, camera and timeline tools that open from this module.
