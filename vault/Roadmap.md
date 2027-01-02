---
tags: [roadmap]
---
# Roadmap

Pending / deferred, by area. `- [ ]` so Obsidian renders checkboxes (Tasks/Dataview can query them).

## App-store release
- [ ] Install a **release Xcode** (beta was removed) → rebuild + install iPhone (scan-fix client bits, [[Scan-Meds and Drug Index]])
- [ ] iOS TestFlight archive (Product ▸ Archive; needs Apple ID at archive time). See `docs/PRODUCTION-RELEASE-RUNBOOK.md` C.1
- [ ] Android: Play Developer API service-account key → `node scripts/play-upload.mjs` one-command uploads
- [ ] Enable Firebase **App Check** (console + native) once a TestFlight/release build shows verified tokens
- [ ] Cloudflare WAF / Bot Fight / rate-limit (dashboard)

## Install size (on-demand assets) — see [[Decisions]]
- [x] MediaPipe / [[FundX]] stripped (~22 MB) → gold1048
- [ ] ONNX runtime ([[KardiQ X]]) → remote (~11 MB, flag-gated)
- [ ] KardiQ X Learn images/content → remote (~8 MB, non-clinical; needs `onerror` fallback)
- [ ] ML Kit face detector → Google **downloadable** model (~8 MB/device)
- [ ] offline clinical KB → download on first launch (biggest ~46 MB; touches offline-first core)
- [ ] **PENDING OWNER STEP: set `PREP_LESSONS_GATED=1`** (Cloudflare Pages env) once older app versions are gone. It makes PrepNucleus lessons and their pictures signed-in only on the server. App builds already on phones fetch them without app proof, so setting it earlier breaks them. The current client signs these requests, so it works in both modes. Not set in the 2026-11-13/14 rollout (PR #2482; lessons, lesson diagrams and CliniX photos load from R2 on first view, `SMD_REMOTE_MEDIA=1`).

## [[AI Control Center]]
- [ ] X-ray ([[ThoreX]]) daily cap — cap belongs at the IMAGE-analysis entry (on-device), not the text `thorex/llm`
- [ ] Per-endpoint precise per-module token cost (currently counts requests, rough cost)

## [[Antibiogram]]
- [x] RIMS Imphal 2022-23 and 2023-24 second reading and integration; gap-state census (`census/gaps.json`);
      SGRH 2012 to 2021 bacterial and 2011 to 2021 fungal newsletters (2026-09-26).
- [ ] Archived-only documents (Sumandeep HIC 2017-18, GIMSR HIC): web.archive.org is unreachable from the cloud
      network; read them from another network. SVIMS 2020 H1's only archive copy is truncated.
- [ ] SGRH 2018 bacterial issue (Vol 25 No 1) is not served by sgrh.com; ask the department for it.
- [ ] Ask BVDU Pune about the 2024 overall table (page 12: levofloxacin 0% beside ciprofloxacin 11 to 37%;
      tetracycline or minocycline 100% for Klebsiella) and SKNMC Pune about the tested numbers behind its
      Pseudomonas lists: both are marked unreliable until the laboratories answer.
- [ ] East and South India have one institution each, so they have no regional pool; any new public
      antibiogram from those regions matters more than another northern edition.
- [ ] Retry the census from an Indian network: several institute and state health portals refused connections
      from the cloud proxy (register reason "the website refused the connection from our network").
- [ ] **Owner decision: held documents.** UCMS & GTB Hospital antibiograms 2023, 2023-24, 2025 (reproduction
      forbidden without the editorial board's permission) and CMC Ludhiana 2012, RGGWCH Puducherry 2017 ("for
      internal use only") were extracted but are not in the app. Integrate only with permission. (The UCMS
      Antimicrobial Policy 2026-27, openly published, was added on the owner's instruction as `UCMS_GTBH_2025`.)
- [ ] Ask SKIMS, GMC Srinagar, AIIMS Bhopal, RIMS Imphal about figures the rules flag as exceptional (vancomycin
      and linezolid in staphylococci, carbapenems in S. Typhi): likely method (disk diffusion) issues. Ask the
      same laboratories whether their enterococcal "gentamicin" is the high-level (synergy) screen: until they
      say so it is shown as intrinsic resistance.
- [ ] Dr. RMLIMS Lucknow 2020 and 2021 print numbers of susceptible isolates under "percentage" headings, without
      the number tested per drug: percentages could be computed if the lab supplies the denominators.
- [ ] 54 of 108 sources do not state their breakpoint standard or edition; ask the networks (NARS-Net, KARS-NET,
      ICMR) to print the M100 edition, since trends across 2022 and 2023 move with the breakpoints.
- [ ] A clinician read of the 18 journal-study notes and focus lines (rewritten 2026-09-26 from the extraction
      logs; facts unchanged, wording new).
- [ ] ICMR AMRSN 2017 to 2022 at stratum level (2023 and 2024 are in; 2024's trend tables give the national
      2017 to 2024 series).
- [ ] ICMR regional-centre (RC) tables: per-centre figures, if ICMR's centre list can be tied to institutions.
- [ ] Knowledge Library Antibiogram tab still reads `ASP_ABG.national` (in minified app.js); point it at `ABG_STORE`
      (ICMR scope) when app.js is next rebuilt.
- [ ] Clinical review of the syndrome-to-specimen map (`SYN` in antibiogram-store.js) by a microbiologist.

## Modules
- [ ] **[[RadioAnatome 3D]] device run** — browser-verified only (SwiftShader). Run on the iPhone + Pixel:
      load time over cellular for the LOD default (~12 MB of the 19.6 MB LOD set for the default systems, from R2),
      frame rate with muscles ON, pinch/pan feel, the living-CT cut plane + slice slider.
- [x] **[[RadioAnatome 3D]] Immersive CT for chest and head-neck** — done 2026-11-12 with ONE whole-body subject
      (s1045, skull vertex to mid-thigh) instead of meshing the neck and thorax-neck subjects.
- [ ] **[[RadioAnatome 3D]] upload the whole-body chunks to R2** — `atlas/3d/body-*.bin.gz` (14 files) via `wrangler r2 object
      put stewardmd-models/atlas3d/<file> --file atlas/3d/<file> --content-type application/gzip --remote`. Phones fall back
      to the committed copy on stewardmd.in meanwhile (after merge to main).
- [ ] **Pages file headroom ~30** (guard raised to 19,600 on 2026-11-13): move RadioAnatome slice images to R2 or exclude
      `data/antibiogram/sources` (build input only) before adding more static files.
- [ ] **[[RadioAnatome]] radiologist review of `ct-live-body-*`** (Beta until `/validation` says verified), and run Immersive
      on the iPhone + Pixel (frame rate with the 572k-triangle whole body, cellular load of ~7 MB).
- [ ] **[[RadioAnatome 3D]] reference rows for the kind "live" structures** (thyroid, carotids, subclavian, brachiocephalic
      vessels, SVC, trachea, right upper lobe, humerus, scapula, pulmonary vein) — read each FMA concept's element list.
- [x] **[[RadioAnatome]] living-torso images are NOT in radiological orientation** — resolved 2026-09-25: `flipX` at display time (see RadioAnatome.md, `docs/radioanatome/ORIENTATION.md`). Original finding: the three
      `ct-live-torso-*` modules display the patient's right on the image's right (liver at column 205/277
      of the displayed coronal slab; `orient.to_display` keeps X unflipped for this RAS volume). Pins are
      unaffected and no side is asserted, but a radiologist expects the liver on the image LEFT. Decide with
      the owner: mirror the images + pins (re-run the pipeline) or label the convention. Found 2026-09-06
      while registering the 3D cut planes; the Visible Human modules should be checked the same way.
- [ ] **[[RadioAnatome 3D]] R2 upload in CI** — chunks are pushed to `stewardmd-models/atlas3d/` by hand
      (`wrangler r2 object put`) after each pipeline run; a Pages/Actions step should diff `manifest.json` sha256s.
- [x] **[[RadioAnatome 3D]] sheet drag** — done: `sheetEl()` binds `ATLAS._bindSheetDrag` (found 2026-11-12).
- [ ] **[[RadioAnatome 3D]] coverage** — 7 canonical structures have no BodyParts3D counterpart
      (cerebellar cortex/WM, corona radiata, nucleus accumbens, paranasal sinus, subarachnoid space,
      vertebral canal). LIVER/LUNG/lobes/HEART are now real surfaces on the living-CT body (torso only);
      the brain/head structures would need a second living subject (e.g. the OpenNeuro MRI + SynthSeg masks).
- [ ] **[[SURGX]] clinical sign-off** — 8 authored protocols, 13 engine overlays, 5 procedures,
      3 cases and 15 evidence records are all `ai_drafted`. Flip `review.status` per item after
      review, then set `smd_surgx_draft` to 0. This is the ONLY thing between the module and use.
- [ ] **[[SURGX]] media sourcing** — 3 uncleared entries in `surgx/media/manifest.json`, each with a
      work order. One (`abscess-deloculation`) is authorable in-house as an inline SVG.
- [ ] [[SURGX]] voice → note: `SMD_VOICE` target + the `/extract` kind `surgx-note` are built and
      tested but not wired to a mic. Per-SECTION mic, not one global one (the opd-emr PR #648 rule).
- [ ] [[SURGX]] Senior Surgeon Mode: `surgx_case` bucket + `mode:"surgx-mentor"` remap exist;
      `MENTOR_SYS` still to be written. Cases are fully playable without it.
- [ ] Missing surgical calculators for `calculators.js` (NOT for SURGX): POSSUM / P-POSSUM,
      Clavien-Dindo, Tokyo Guidelines grading, LRINEC, Boey, Mannheim Peritonitis Index.
- [x] Apply SURGX's `?v=<contentVersion>` content-fetch fix to [[CliniX]] — done 2026-08-26.
      `clinix-content.js` now fetches the manifest `no-store` and everything else with
      `?v=<contentVersion>`; pinned by `test/clinix-content-version.test.mjs`.
- [ ] **[[CliniX]] clinical sign-off** — content is `ai_drafted` and the review gate hides ALL of it
      from students. Flip `review.status` to `approved` per skill after review. This is the ONLY
      thing between the module and student testing.
- [ ] **[[CliniX]] media sourcing** — 10 uncleared entries in `clinix/media/manifest.json`, each with
      what is needed and where to look. Openly-licensed or permitted embeds only; the 3 that render
      today are self-authored diagrams.
- [ ] [[CliniX]] decide whether the exam-vocabulary firewall widening should apply app-wide (it would
      fix the two-token clarify trap for doctors typing "JVP" too, not just students)
- [ ] [[ICU]] v2 redesign deploy (rules+indexes, emulator + 2-device test); alert-safety push
- [ ] [[KardiQ X]] photo-dx pivot (image-based model) — ≤$35 GPU-VM overnight build
- [ ] [[Medical Knowledge Base]] — Obsidian → build pipeline for clinical content; dx-mgmt enrichment merge
- [ ] [[FollowCare]] owner TODOs (clinician thresholds, translations, R2 bind, WhatsApp BSP)
- [ ] [[RxChoice]] Phase 2 — pharmacy availability + live prices (MRP is a list price today), patient
      selection (`smd_rxchoice_patient_selection`), refill savings. Also: per-brand strength is only
      recoverable from the brand NAME for most combination rows, so a `strength_mg` column on `drugs`
      would let RxChoice match combinations on the composition instead of on naming convention.

## [[Medical Core]] — blocked on data and people, not on code

Phase 1 (deterministic: patient state, what changed, missing information, unit and freshness checks)
is BUILT behind `smd_medcore`, default OFF, with the four ML hazards in the executable safety case.
Steps 12 onward of `vault/modules/Medical Core.md` cannot start until these exist. They are NOT
engineering tasks.

- [ ] **A dataset.** Retrospective ICU/ward data from a named hospital, under a written agreement,
      de-identified before it leaves the hospital boundary. Nothing from step 13 on can begin
      without it, and no amount of engineering substitutes for it.
- [ ] **Ethics / institutional approval** for the retrospective analysis, and a named data custodian.
- [ ] **A clinician to own the label definitions.** `medcore/data/outcomes.json` has five outcomes
      written so they can be argued with; each needs its risk-set entry rule, exclusions and
      censoring confirmed by the Critical Care lead before any labelling.
- [ ] **An adjudication process.** At least 200 positives and 200 near-misses per outcome reviewed,
      with inter-rater agreement reported in the dataset card.
- [ ] **A named approver** who can move anything from VERIFIED (software) to CLINICALLY APPROVED.
      Nothing in Medical Core has that status and nothing in the repo can grant it.
- [ ] Clinical sign-off on the three unapproved packs: `units.json` (conversion factors and
      plausibility bounds), `freshness.json` (staleness windows), `change-bands.json` (what size of
      change is worth a clinician's attention).

- [x] The missing **CAM-ICU** calculator in `calculators.js` — added 2026-09-19 (Ely, JAMA 2001;
      SCCM PADIS 2018). Distinct from the general CAM (Inouye 1990) already under Neurology, which
      needs a patient who can be interviewed. Test: `test/camicu.test.mjs`.

## [[WardSynQ]] — blocked on people, not on code

Recorded 2026-09-05 after the notification chain was completed and demonstrated on a device. These
are NOT engineering tasks and should not be picked up as if they were.

- [ ] **Resuscitation committee: approve the escalation policy** — response windows and responder
      tiers. This is the sole remaining blocker on HAZ-DET-01. The chain is built and demonstrated on
      hardware; the policy it carries is unapproved seed content.
- [ ] **Clinical sign-off on every threshold pack** — MEOWS cut-offs (obstetric lead), PEWS bands
      (paediatric lead), critical-result limits including paediatric ranges, interaction/allergy/dose
      packs (pharmacy). ZERO of 16 hazards have sign-off today.
- [ ] Carry a REAL patient's escalation end to end. The 2026-09-05 demonstration used `DEMO-PAT-1`.
- [ ] A pager/SMS/phone vendor, if the ward wants a channel that reaches somebody not already at a
      screen. Mobile push is shipped and proven; the ladder below it is not.

Engineering that is deliberately NOT started:
- [ ] **CTG / fetal monitoring** — a large separate hazard under HAZ-MAT-01. Needs clinical scoping
      before a line is written; an unapproved implementation here would be worse than none.
- [ ] Service worker for the WardSynQ surfaces; barcode hardware; replace the secops content digest
      with real asymmetric signing.

## Security / ops
- [ ] Rotate: Mac pw, admin token (done?), 2Factor, Green-API, GHIS, Resend, keystore; move+rotate the Firebase-admin JSON out of ~/Downloads
- [ ] Gemini model migration before 2027-01-28 (env-swappable)

## MaiK Local/Cloud policy (added 2026-09-11, PR #1072)
- [ ] Remove the `smd_maik_hard_local="0"` recovery switch in maik-engine.js after one release in production (it restores the pre-2026-09-11 cloud fall-through; a recovery switch that survives becomes a mode)
- [ ] Native `totalMemory` + `freeDisk` in capacitor-llama available() (Android StatFs/MemoryInfo.totalMem, iOS physicalMemory/volumeAvailableCapacityForImportantUsage); the JS already reads both
- [ ] Run test/run-local-translate-eval.mjs against MAiK Horizon (Gemma 4 E2B) and fill CAPS.lang only from a passing run

## On-device engine concurrency (2026-09-11, from a real consult)
- [ ] The 4B packs take tens of seconds per structured pass on an iPhone 15 Pro. Measure Scribe refine latency on device and consider raising refineEveryChunks (or drafting only on Stop) for packs above ~2 GB
- [ ] MedGemma 4B returned prose instead of JSON for a Telugu Scribe dictation in at least one run; measure the JSON-adherence rate per pack and record it as a caps.json score rather than the current 0/1/2 guess

- [ ] **MLX on iPhone (2026-09-28, flag `smd_maik_mlx`, linked, app on iOS 17):** `npm install` to regenerate package-lock.json; first Xcode compile of `local-plugins/capacitor-mlx`; first run on a phone (`docs/MAIK_MLX_SPIKE.md` Phase 4 steps); then the MTP drafter (238.9 MB) and KV reuse, each measured on a phone.
- **Bonsai 2 27B (PrismML, 2026-09-17):** needs PrismML's llama.cpp fork (PTQ1_0/PQ2_0 + Hadamard runtime); mainline b10502 in `capacitor-llama` rejects the files. Adopt by moving the plugin to the fork (iOS xcframework + Android submodule) or when mainline carries the types. See Decisions 2026-09-19.

## MaiK Scribe quota accounting (2026-09-19, server side landed)
- [x] **opd-emr.js sends `sec`** on the opd-scribe refine — `scribeSendPrep` -> `scribeSec()`, the delta
      since the last refine actually SENT (test/opd-emr-scribe-sec.test.mjs). The server's 45s-per-call
      floor now only applies to a caller that omits it.
- [ ] `assessment` (assessLLM) currently charges 0 because it re-reads the same ambient audio the
      opd-scribe refine already charged. If it ever runs standalone, it must send its own `sec`.
- [ ] No client reads the new `contradictions` array in the opd-scribe response yet.

## Universal Search phase 2 (added 2026-09-21)
- [ ] Scheme Search provider (`/api/schemes/search`), CliniX/SURGX content providers (manifest is lazy; needs a cached title index), OPD/ICU patient jump (PHI review first).

## Every branch, wave 2: needs the server (owner's ticked list, 2026-09-25)
Wave 1 is built and ON: [[Specialty Kits]] (26), [[Clinical Documents]], [[Review Desk]], source watch.
Wave 2 is **built and ON** since 2026-09-25 ([[Colleagues]]): B1 referral, B2 case room, B3 handover sync,
B7 hospital kit versions, E3/E4 kit history, F1 review sync. Native users get it with the next build.
Follow-ups: an in-app badge for new items; a per-uid push token directory instead of
the token scan; unit-level (not per-doctor) history if hospitals ask for it.
Not ticked (owner left them out): B4 audit dashboard, B5 case library.
Also pending on people, not code: clinical review of all ai_drafted content (use the Review Desk),
native-speaker check of the Telugu and Hindi consent forms and handouts.

## MaiK Cloud: relevance gate and input cost (added 2026-09-26, PR maik-no-passage-talk)
- DONE (PR maik-kb-relevance) **Relevance gate**: replaced by the name gate (flag `smd_kb_gate`,
  Decisions 2026-09-26). 404-question benchmark `test/maik-kb-relevance.test.mjs`: mis-routes 88 -> 0,
  off-topic KB text 427k -> 0 chars. Open: it abstains on 92 of 404 (general answer, no notes); grow
  `KB_NAMES` from those abstains.
- DONE (PR maik-kb-relevance) **Duplicated KB text**: the server ranks only claims the notes do not
  carry (guideline recommendations); mean 1,196 chars saved per grounded question.
- [x] **On-device** (PR #1245, 2026-09-26): `maik-local.js` runs an ES5 copy of the meta-talk filter,
  pinned to the Cloud file by a parity test. Move both copies into one kb/ai UMD file if a third caller
  appears. The fine-tuned framing ("Reference material ... above") is unchanged.

## Clinical Reasoning + Antibiotic engine accuracy
Plan: `kb/validation/PLAN-DX-ABX-10.md` (baseline audit `kb/validation/AUDIT-2026-09-26.md`). See [[Clinical Reasoning]].
- [ ] Phase 0: data split, held-out set to 300, adjudicated abx labels, CI gate
- [ ] Phase 1: gate respects `antibioticRelevant`; can't-miss rules (`smd_gate_v2`)
- [ ] Phase 2: text extraction synonyms + numeric labs + confirm chips (`smd_nlp_v2`)
- [ ] Phase 3: base-rate priors, anchors, pertinent negatives, confusion clusters (`smd_rank_v3`)
- [ ] Phase 4: calibrated confidence (`smd_calib`). "Not enough information" part built (default OFF, 2026-09-27); calibration map and match-strength bands not started
- [ ] KB content (`smd_kb_v2`, built default OFF 2026-09-27): clinician review of the hepatobiliary rules; re-key the gold viral / biliary cases with the new findings
- [ ] Prevalence prior (`smd_prior_v1`, mechanism built default OFF 2026-09-27): needs a hospital's aggregate diagnosis counts to validate
- [ ] Differentiating questions on Select (`smd_dx_ask`, built default OFF 2026-09-27): owner review of the flow; later the same questions in OPD Ask MaiK
- [x] Plain view of the Dx workspace (`smd_dx_simple`): default ON 2026-09-27, owner approved. Remaining: reaches the native app only after build-www, cap sync and a native rebuild; retire the classic view once nobody opts out
- [ ] Engine: KB `assoc` carries `not`-clause terms, so an excluded finding raises and "supports" the disease (neck stiffness -> chikungunya 41 -> 56). Fix behind a flag, re-measure floors
- [ ] Phase 5: one drug resolver with host modifiers, adjudicated regimens (`smd_rx_v2`)
- [ ] Phase 6: shadow-mode validation + clinician sign-off

## Dose calculator (started 2026-09-28, owner request)
Weight/age/kidney/liver-aware doses from our monographs, reached from the Drugs tile, each drug page,
patient screens (ICU, Ward Sync, OPD) and All tools/search. Owner reviews the extraction; dialysis
switch in scope. Behind flag `smd_dose_calc` (default ON since 2026-09-28).
- **Phase 1 (done 2026-09-28):** `scripts/lib/dose-parse.mjs` + `scripts/build-dose-rules.mjs` ->
  `data/dose-rules.json.gz` (1,532 monographs: 362 per-kg, 64 per-m2, 906 fixed, 200 text; 209 with
  numeric renal bands, 243 with dialysis notes, 88 with Child-Pugh rules; 0 round-trip rejections).
  Only unambiguous numbers become rules; everything else stays text. Tests: `test/dose-parse.test.mjs`.
  Owner review page (artifact "Dose Rules Review", db collection `verdicts`), generated by
  `scripts/build-dose-review-page.mjs`; read the marks back and fix the parser before phase 2 ships.
- **Phase 2 (done 2026-09-28):** `dose-calc.js` engine + screen (weight, age group, caps, IBW/AdjBW,
  exact + practical rounding, fixed-dose "not weight-based"). `test/dose-calc.test.mjs`.
- **Phase 3 (done 2026-09-28):** kidney (CG / Schwartz / typed CrCl, bands, dialysis switch, verified
  renal table first) and liver (Child-Pugh) in the same screen.
- **Phase 4 (done 2026-09-28):** Drugs sheet, All tools + search, drug page button, ICU (patient + per
  drug), OPD. `test/run-dose-calc-ui.mjs`. See [[Dose Calculator]].
- **Phase 5 (done 2026-09-28):** owner confirmed the monograph doses are verified; `smd_dose_calc`
  now defaults ON and the "UNDER REVIEW" pill is gone. The review page stays for spot checks.
Gotcha: our levothyroxine record says 1.6 mcg/kg/day (the owner's example used 1.7).

## Neonatal layer (built 2026-09-30; `smd_neo` ON as Beta since 2026-10-01) - see [[Neonatal]]
- [ ] Owner: licence decisions (INTERGROWTH-21st, WHO 2024 SBI CC BY-NC-SA IGO, NICE international use,
      ASHP S4S, VON, StatPearls CC BY-NC-ND, BAPM, CC BY-NC papers, Rush exponential velocity).
- [ ] A named neonatologist reviews each file in the Review Desk; approved files move to `reviewed` with
      `review.by` + `review.date` (the validator requires both).
- [ ] Data gaps: preterm fluid volumes by day and gestation, Na/K/Mg requirements, Indian vial strengths
      (none in the brand catalogue), neonatal BP by gestation, term Hb/platelets after day 1, Dunn nomogram,
      Hartford nomogram lines, placing reflex, OSST/BSRI (see the scores file).
- [ ] Device check on iPhone + Android: running `?v=` token, 360 px, dark mode, Copy/Print in the WebView.
- [x] "No neonatal dose on file. Do not extrapolate." now applies to all users (flag ON by default, 2026-10-01).

## OPD Queue to 10/10 (plan `design-plans/opd-queue-10-of-10.md`, started 2026-11-09)
Done 2026-11-09: one record per patient, truthful backup card, clinic set-up in the app, the new queue
screen behind `smd_opd_q2`, tests in CI. See [[OPD Queue]].
- [ ] Owner: run one clinic session on a phone with the new layout on (Settings > Queue screen), then decide the default.
- [ ] Native rebuild so the phone gets it (`build-www` > `cap sync` > rebuild); nothing was checked on a device.
- [ ] Merge screen for records duplicated before the fix (same name plus same phone or MR number; doctor confirms each).
- [ ] `personal-clinic.js addPatient`: same `length + 1` number reuse when it mints an ID itself.
- [ ] Last-visit summary on top of the assessment for a returning patient (`opd-emr.js`).
- [ ] Check-in sheet (`patient-register.js`) and assessment screen: visual audit, not done.
- [ ] Patients as a view inside the queue (today the tab opens My Clinic).
- [ ] Analytics: titles that state the question; the four stat figures moved off the queue live nowhere else yet.
- [ ] Earlier screen still uses `window.confirm` / `prompt`; goes away when `smd_opd_q2` becomes the only screen.
- [ ] `addhosp` still opens the Connect EMR wizard in a browser.
- [ ] AI evals in CI: run `test/run-dx-audit.mjs` and a scored scribe-extraction set; fail on a drop.
- [ ] Split `functions/api/queue/[[path]].js` (7,679 lines) and `opd-emr.js` (419 KB). Move-only, tests unchanged.
- [ ] `PRODUCT.md` / `DESIGN.md` (impeccable init needs the owner).

## ICD Search and Scheme Search, 2026-11 look (flag `smd_ref_ui2`, shipped default ON 2026-11-10)
- [ ] Owner check on a phone after build-www, cap sync and a native rebuild (only verified in headless Chrome).
- [ ] After owner approval: delete the earlier markup branches and the `smd_ref_ui2` flag.
- [ ] Lift the shared palette (`.q2app` in queue.css, `.r2` in ref-ui.css) into one token file.

## Living patient (2026-12-29)
- [ ] Clinician review of the 25 signs and the step by step words (neurology, ophthalmology, ENT).
- [ ] Time it on a mid-range Android phone and an older iPhone; only software rendering was possible when it was built.
- [ ] Glasses, pinhole and visual fields; tongue and palate, so the last face figures can leave the older patient.
