---
tags: [module, ai, imaging]
status: CODE-GATED BETA since 2026-09-25 (owner decision): hidden by default, unlocked per device with a StewardMD access code (SMD_XACCESS, experimental.js + functions/_experimental.js); model clinically unvalidated + regulatory-pending
flag: smd_kardiox (def:false; SMD_XACCESS sets it to 1 on a successful unlock; ?kardiox=1 for testers). Every open passes SMD_XACCESS.gate("kardiox")
---
# KardiQ X

ECG interpretation + unified cardiology learning (ECG atlas + Kardia echo lessons, cases, ProbeLab, AngioLAB, MCQs, and echo calculators). Web sibling of [[FundX]] (NOT SwiftUI — the README overrides the Swift prompt). ECG AI stays gated OFF (`smd_kardiox`, `SMD_XACCESS`) pending clinician sign-off + on-device visual + real backend + regulatory; Learn (`kxlearn`, Home tile **KardiQ X**) is open without an AI access code (owner decision 2026-12-09 merged the separate Kardia Home tile into KardiQ X).

## Key files
- `kardiox-*.js` — providers (`kardiox-providers.js`), ORT engine (`kardiox-ort.js`), model manager, net client
- `kardiox-content-pack.js` + `kardiox-content.js` — the Learn atlas (1,141 lessons + quiz). Legacy 872 third-party JPGs under `assets/kardiox-learn/` were withdrawn in Phase 1 (`licecg`, 2026-12-12): removed from `www/`, Pages (`scripts/pages-build.sh`), `_middleware.js`, `/api/ecg-atlas/[name]`, and `HEAD` (kept in git history; dimensions saved in `tools/kardiox-learn-legacy.json`), `[blog]` prefixes stripped from 65 titles, and lessons/quizzes show `"ECG image being redrawn"` and in Phase 2 (`licecg`, 2026-12-12) 714 lessons were re-rendered from real 100 Hz PTB-XL signals (`tools/ptbxl-build-atlas.mjs`, `tools/kardiox-ptbxl-map.mjs`, `tools/render-ptbxl-ecg.py`) into `assets/kardiox-learn-v2/` (634 WebPs + `credits.json`, CC BY 4.0); 423 unmatched lessons remain `"ECG image being redrawn"` (owner to-do below). A strict follow-up (`licecg-strict`, 2026-12-12) withdrew partial matches: a lesson now keeps an image only when every finding in its title, diagnostic criteria or finding tags maps to an SCP code in the record (diagnostic codes at likelihood >= 50, rhythm codes as present) and the record carries no contradicting code (SR against a non-sinus/AV-block/paced lesson, NORM against an abnormal lesson, an extra infarct territory, or a conflicting rhythm family); records with the fewest extra asserted codes are preferred. 457 lessons keep an image (426 WebPs, 373 records); 680 are pending redraw. Per-lesson verdicts are in `docs/kardiox-ptbxl-matches.csv`.
- optional ACS panel: `feat/kardiox-acs` (HEART/TIMI, flag `smd_kardiox_acs`)

## Model / inference
- **On-device**: ONNX Runtime Web (`onnxruntime-web`, WASM) inside the WebView; model weights fetched from the **PUBLIC R2 bucket `stewardmd-kardiox-models`** (India; train bucket has PHI so can't be public) — not bundled. Runtime WASM still bundled (see [[Roadmap]] on-demand).
- **Backend/mock**: RemoteAnalyzer (`/api/kardiox`) + mock analyzer. Flag-gated.

## Photo-dx pivot
image→signal digitisation loses the diagnosis → pivot to IMAGE-based model (Yale recipe: ecg-image-kit → EfficientNet). See [[Roadmap]].

## Gotchas
- On-device parity: export is bit-faithful (1e-5); the 77.5% A/B was a torchvision-version artifact.
- CORS fix + `imageSmoothingQuality=high` to match cloud.
- Learn state does NOT live in the content records. `status`/`masteryPct`/`bookmarked` are fields of
  the shipped read-only pack; writing them is lost on reload. `kxProgress` (localStorage) is the
  source of truth, and `mockLibrary` overlays it onto every row — add new state there, not in the
  pack. Mastery needs correct answers on TWO SEPARATE days, so a single quiz never masters a lesson.
- The 1,041-lesson pack is all `tier:"atlas"`; the library's tier chips must carry an Atlas chip or
  every filter hides it (only the default "All" chip and search reach it).
- **One button, two click handlers.** The router owns a DELEGATED listener on `#kardioxRoot`
  (`init()`), while individual screens set `host.onclick` on `#kxScroll`, a DESCENDANT. A screen
  handler that does not stop propagation therefore runs AND then the router's `onClick` runs for the
  same `data-act`. That is how the lesson bookmark ended up toggling the store twice and netting
  zero. Rule: a `data-act` emitted by exactly one screen belongs to that screen — do not also add a
  case for it to the router's switch.
- Tests that swap providers must call `SMD_KARDIOX_PROVIDERS.use()` **after** `KARDIOX.open()`:
  `open()` fires `checkBackend()`, whose health probe sets `_active = null` when it settles, silently
  discarding an assembly injected beforehand. `?kardioxbackend=0` makes it early-return instead.

## Tests
- `node test/kardiox-providers.test.mjs` / `test/kardiox-screens.test.mjs` — unit (in the CI glob).
- `node test/run-kardiox-progress-ui.mjs` — **real headless Chrome**, the Learn-progress regression
  net: ring denominator, store overlay onto rows, Atlas chip filtering, and a bookmark surviving a
  full reload. Not in CI (no browser job); run it by hand when touching the library/lesson screens.

## Phase 2 PTB-XL re-render & Owner To-Do (pending ECG images)
- **Matched & rendered (`licecg` Phase 2, 2026-12-12):** 714 lessons mapped via `tools/kardiox-ptbxl-map.mjs` to 517 real 100 Hz PTB-XL records (`records100/`), rendered by `tools/render-ptbxl-ecg.py` at legacy dimensions into 634 WebPs under `assets/kardiox-learn-v2/` with `assets/kardiox-learn-v2/credits.json` (`"PTB-XL, Wagner et al., PhysioNet, CC BY 4.0"`).
- **Strict remap (`licecg-strict`, 2026-12-12):** the mapper now unions every asserted finding (title + diagnostic criteria + finding tags, with non-assertion items such as exclusion lists, differentials, alternatives and simile morphology skipped) and requires all of them in one record, with no contradicting code (see `strictContradictions` in `tools/kardiox-ptbxl-map.mjs`; first-degree AV block is exempt from the SR rule because PTB-XL co-codes SR with 1AVB). 457 lessons keep an image (426 WebPs from 373 records); selection prefers the fewest extra asserted codes. Any finding with no SCP equivalent (junctional escape, prominent U waves, electrolyte patterns, pacing malfunction, channelopathies) leaves the lesson pending. Tests: `test/licecg-strict.test.mjs` (lead examples, SR/NORM rules, 30-lesson sample against `credits.json`), plus updated counts in `test/licecg-phase1.test.mjs` and `test/licecg-phase2.test.mjs`. Full per-lesson report: `docs/kardiox-ptbxl-matches.csv`. Rebuild: `PTBXL_DIR=<cache> node tools/ptbxl-build-atlas.mjs`.
- **Owner to-do (`ecgImagePending: true`, shows `"ECG image being redrawn"`):** 680 lessons have no clean PTB-XL SCP equivalent or no record satisfying every finding without contradiction (rare rhythms, channelopathies, specific electrolyte waveforms, pacing malfunctions, technical artifacts, cardiomyopathy/pericarditis/PE patterns, paediatric variants, multi-finding lessons with no matching combination record) and await real open-licensed ECG tracings (e.g. MIT-BIH / bespoke CC BY sources). The grouped lists below are the Phase 2 snapshot; the CSV above is the current authoritative list:

### Ventricular tachycardia / AIVR / VT vs SVT (no VT records in PTB-XL) (62)
`vtach-01`, `aivr-01`, `vt-vs-svt-01`, `tb-litf-accelerated-idioventricular-rhythm-aivr`, `tb-litf-bidirectional-ventricular-tachycardia-bvt`, `tb-litf-idiopathic-fascicular-left-ventricular-tachycardia`, `tb-litf-marathon-related-ecg-exasperation`, `tb-litf-pain-free-and-in-vt`, `tb-litf-right-ventricular-outflow-tract-rvot-tachycardia`, `tb-litf-ventricular-tachycardia-monomorphic-vt`, `tb-litf-vt-or-not-vt`, `tb-litf-vt-versus-svt`, `tb-ecg-blog-an-interesting-holter-strip`, `tb-ecg-blog-polymorphic-ventricular-tachycardia-during-a-stress`, `tb-ecg-blog-smartwatch-rhythm-strip`, `tb-ecg-blog-sustained-ventricular-tachycardia`, `tb-ecg-blog-ventricular-tachycardia`, `tb-ecg-blog-ventricular-tachycardia-after-inferior-myocardial-i`, `tb-ecg-blog-ventricular-tachycardia-in-a-patient-with-cad-and-a`, `tb-ecg-blog-ventricular-tachycardia-with-successful-atp`, `tb-ecg-blog-ventricular-tachycardia-unsuccessful-antitachycardi`, `tb-ecg-expert-review-what-are-the-criteria-for-determining-that`, `tb-ecg-case-52`, `tb-ecg-case-64`, `tb-ecg-case-111`, `tb-ecg-case-112`, `tb-ecg-case-117-accelerated-idioventricular-rhythm-aivr`, `tb-ecg-case-123`, `tb-ecg-case-143-ventricular-tachycardia-with-underlying-sinus-t`, `tb-ecg-case-187-accelerated-idioventricular-rhythm`, `tb-ecg-case-259-monomorphic-ventricular-tachycardia`, `tb-ecg-case-270-ventricular-tachycardia-and-atrial-fibrillation`, `tb-ecg-case-274-monomorphic-ventricular-tachycardia`, `tb-ecg-case-290-monomorphic-ventricular-tachycardia-with-acute-`, `tb-ecg-case-343-monomorphic-ventricular-tachycardia`, `tb-ecg-case-383-acute-infero-lateral-mi-with-accelerated-idiove`, `tb-ecg-case-385-dual-pacemaker-pattern-converting-to-ventricula`, `tb-ecg-case-395-monomorphic-ventricular-tachycardia`, `tb-ecg-case-403-monomorphic-ventricular-tachycardia`, `tb-ecg-case-502-ventricular-tachycardia-vt-monomorphic`, `tb-ecg-ecg-anti-tachycardia-function-of-icd`, `tb-ecg-ecg-av-sequential-pacing-to-ventricular-tachycardia`, `tb-ecg-ecg-ecg-basics-accelerated-idioventricular-rhythm`, `tb-ecg-ecg-ecg-basics-ventricular-tachycardia`, `tb-ecg-ecg-non-sustained-ventricular-tachycardia`, `tb-ecg-ecg-regular-really-wide-qrs-tachycardia`, `tb-ecg-ecg-spontaneously-changing-conduction-in-wide-complex-ta`, `tb-ecg-ecg-ventricular-tachycardia`, `tb-ecg-ecg-ventricular-tachycardia`, `tb-ecg-ecg-ventricular-tachycardia-in-a-patient-with-myopathy`, `tb-ecg-ecg-ventricular-tachycardia-with-pvcs`, `tb-ecg-ecg-wide-complex-tachycardia`, `tb-ecg-ecg-wide-complex-tachycardia-12-lead-ecg-and-rhythm-stri`, `tb-ecg-ecg-wide-complex-tachycardia-converted-by-adenosine`, `tb-ecg-ecg-wide-complex-tachycardia-left-bundle-branch-block`, `tb-ecg-ecg-wide-complex-tachycardia-left-bundle-branch-block-wi`, `tb-ecg-ecg-wide-complex-tachycardia-in-a-patient-with-wpw`, `tb-ecg-ecg-wide-complex-tachycardia-v-tach`, `tb-ecg-ecg-wide-complex-tachycardia-ventricular-tachycardia`, `tb-ecg-ecg-wpw-after-cardioversion-from-wide-complex-tachycardi`, `tb-ecg-blog-aivr`, `tb-ecg-blog-aivr-accelerated-idioventricular-rhythm`

### Hyperkalaemia / hypokalaemia / electrolyte-specific waveform (no specific K/Ca/Mg SCP code in PTB-XL) (49)
`hyperkalemia-01`, `hypokalemia-01`, `hypercalcemia-01`, `hypocalcemia-01`, `hypomagnesemia-01`, `hypokalemia-u-01`, `tb-litf-hypokalaemia-ecg-changes`, `tb-litf-metabolic-mayhem`, `tb-litf-u-wave`, `tb-ecg-case-4-hyperkalemia`, `tb-ecg-case-9-hypercalcemia`, `tb-ecg-case-10`, `tb-ecg-case-25-hypokalemia`, `tb-ecg-case-26`, `tb-ecg-case-36`, `tb-ecg-case-41`, `tb-ecg-case-44`, `tb-ecg-case-58-calcium`, `tb-ecg-case-59`, `tb-ecg-case-78-chronic-renal-failure`, `tb-ecg-case-81`, `tb-ecg-case-99`, `tb-ecg-case-116`, `tb-ecg-case-132`, `tb-ecg-case-164-marked-hyperkalemia`, `tb-ecg-case-183-hypokalemia`, `tb-ecg-case-189-renal-failure`, `tb-ecg-case-208-urgent-diagnostic-cardiac-catheterization`, `tb-ecg-case-227-ventricular-repolarization-is-prolonged`, `tb-ecg-case-282-hyperkalemia`, `tb-ecg-case-301-k-2-4-meq-l`, `tb-ecg-case-308-hypercalcemia`, `tb-ecg-case-325-quinidine`, `tb-ecg-case-327-hypercalcemia`, `tb-ecg-case-335-acute-pancreatitis`, `tb-ecg-case-408-hypocalcemia-calcium-6-9-mg-dl`, `tb-ecg-case-429-hypokalemia`, `tb-ecg-case-430-cerebellar-hemorrhage-cva-t-wave-pattern`, `tb-ecg-case-437-hypokalemia`, `tb-ecg-case-442-hyperkalemia`, `tb-ecg-case-448-hypercalcemia`, `tb-ecg-case-469-hyperkalemia`, `tb-ecg-case-486-renal-failure`, `tb-ecg-case-488-renal-failure-with-severe-hyperkalemia`, `tb-ecg-case-494-chronic-renal-failure`, `tb-ecg-ecg-early-hyperkalemia`, `tb-ecg-ecg-extreme-hyperkalemia`, `tb-ecg-ecg-hyperkalemia`, `tb-ecg-ecg-hyperkalemia-in-a-dka-patient`

### Junctional rhythm / escape / tachycardia / PJC (not coded in PTB-XL) (29)
`junctional-escape-01`, `junctional-tachycardia-01`, `tb-litf-accelerated-junctional-rhythm-ajr`, `tb-litf-junctional-escape-rhythm`, `tb-litf-premature-junctional-complex-pjc`, `tb-ecg-blog-interesting-holter-strip`, `tb-ecg-blog-junctional-escape-rhythm-very-slow`, `tb-ecg-blog-junctional-escape-rhytm`, `tb-ecg-blog-sick-sinus-syndrome`, `tb-ecg-case-21`, `tb-ecg-case-73`, `tb-ecg-case-131`, `tb-ecg-case-229-av-junctional-bradycardia`, `tb-ecg-case-254-slow-junctional-escape-rhythm`, `tb-ecg-case-264-cardiac-catheterization-laboratory-for-percutan`, `tb-ecg-case-338-sinus-with-av-dissociation-and-accelerated-junc`, `tb-ecg-case-427-junctional-bradycardia`, `tb-ecg-case-432-atrial-fibrillation-with-complete-heart-block-a`, `tb-ecg-case-454-accelerated-junctional-rhythm-with-occasional-s`, `tb-ecg-ecg-av-block-of-undetermined-type`, `tb-ecg-ecg-ecg-basics-accelerated-junctional-rhythm-overriding-`, `tb-ecg-ecg-ecg-basics-junctional-rhythm`, `tb-ecg-ecg-ecg-challenge-grouped-beating-double-tachycardia-ans`, `tb-ecg-ecg-inferior-wall-m-i-with-junctional-rhythm`, `tb-ecg-ecg-instructors-collection-ecg-immediate-post-defibrilla`, `tb-ecg-ecg-an-irregular-bradycardia`, `tb-ecg-ecg-pediatric-ecg-with-junctional-rhythm`, `tb-ecg-ecg-third-degree-av-block-and-junctional-escape-rhythm-w`, `tb-ecg-blog-high-grade-avb`

### Acute pericarditis / pericardial effusion / electrical alternans (not coded in PTB-XL) (23)
`pericarditis-vs-mi-01`, `pericarditis-01`, `effusion-alternans-01`, `tb-litf-ecg-findings-in-massive-pericardial-effusion`, `tb-litf-pericarditis-ecg-changes`, `tb-litf-pr-segment`, `tb-ecg-case-34`, `tb-ecg-case-47`, `tb-ecg-case-60`, `tb-ecg-case-71`, `tb-ecg-case-80`, `tb-ecg-case-134-acute-pericarditis-with-effusion`, `tb-ecg-case-205-acute-pericarditis`, `tb-ecg-case-207-pericardial-tamponade`, `tb-ecg-case-231-post-operative-acute-pericarditis`, `tb-ecg-case-236-electrical-alternans`, `tb-ecg-case-256-acute-pericarditis`, `tb-ecg-case-303-congestive-heart-failure-due-to-systemic-hypert`, `tb-ecg-case-363-acute-pericarditis`, `tb-ecg-case-464-acute-evolving-pericarditis`, `tb-ecg-case-526-pericardial-effusion-with-cardiac-tamponade`, `tb-ecg-case-533-acute-myopericarditis`, `tb-ecg-ecg-pericarditis`

### Pacemaker malfunction / failure / oversensing / PMT / CRT / atrial pacing (only normal PACE in PTB-XL) (23)
`failure-to-capture-01`, `oversensing-01`, `crt-biv-01`, `pmt-01`, `tb-litf-pacemaker-malfunction`, `tb-litf-pacemaker-panic-2`, `tb-litf-post-op-pacing-puzzler`, `tb-ecg-blog-pacemaker-ecg-pseudofusion-fusion`, `tb-ecg-case-142`, `tb-ecg-case-158-dual-chamber-pacemaker-with-av-sequential-pacin`, `tb-ecg-case-277-atrial-electronic-pacing-with-normal-av-conduct`, `tb-ecg-case-294-av-sequential-pacing`, `tb-ecg-case-295-a-v-sequential-pacing`, `tb-ecg-case-315-atrial-pacing-with-ventricular-sensing-and-intr`, `tb-ecg-ecg-acute-m-i-with-right-bundle-branch-block-and-atrial-`, `tb-ecg-ecg-atrial-pacing`, `tb-ecg-ecg-atrial-pacing-in-a-patient-with-acute-inferior-wall-`, `tb-ecg-ecg-atrial-pacing-with-right-bundle-branch-block`, `tb-ecg-ecg-ecg-basics-biventricular-pacemaker`, `tb-ecg-ecg-ecg-basics-atrial-pacing`, `tb-ecg-ecg-ecg-basics-pacemaker-failure-to-capture`, `tb-ecg-ecg-pacemaker-rhythm-right-ventricular-pacing-triggered-`, `tb-ecg-ecg-transcutaneous-pacemaker-failure-to-capture-and-fals`

### Cardiomyopathy (HCM / apical HCM / Takotsubo / DCM / RCM / Duchenne) (21)
`takotsubo-01`, `hcm-01`, `tb-litf-apical-hypertrophic-cardiomyopathy-ahc`, `tb-litf-dilated-cardiomyopathy-dcm`, `tb-litf-hypertrophic-cardiomyopathy-hcm`, `tb-litf-restrictive-cardiomyopathy`, `tb-litf-takotsubo-cardiomyopathy`, `tb-ecg-case-14-apical-hypertrophic-cardiomyopathy-yamaguchi-s-s`, `tb-ecg-case-17-hypertrophic-cardiomyopathy`, `tb-ecg-case-407-dilated-cardiomyopathy`, `tb-ecg-case-409-hypertrophic-cardiomyopathy`, `tb-ecg-case-416-heart-failure-due-to-dilated-cardiomyopathy-crt`, `tb-ecg-case-417-dilated-cardiomyopathy`, `tb-ecg-case-426-apical-hypertrophic-cardiomyopathy-yamaguchi-sy`, `tb-ecg-case-465-chronic-dilated-cardiomyopathy-left-ventricular`, `tb-ecg-case-468-dilated-cardiomyopathy`, `tb-ecg-case-480-dilated-cardiomyopathy-with-pulmonary-emboli`, `tb-ecg-case-503-hypertrophic-cardiomyopathy-hcm`, `tb-ecg-case-514-takotsubo-cardiomyopathy-with-wellens-type-t-wa`, `tb-ecg-case-536-takotsubo-stress-cardiomyopathy`, `tb-ecg-ecg-takotsubo-cardiomyopathy`

### Special ischaemia sign without PTB-XL SCP code (Wellens / de Winter / Aslanger / Sgarbossa / hyperacute T) (19)
`wellens-01`, `de-winter-01`, `hyperacute-t-01`, `sgarbossa-01`, `tb-litf-aslanger-pattern-another-omi`, `tb-litf-de-winter-t-wave`, `tb-litf-katz-wachtel-phenomenon`, `tb-litf-omi-replacing-the-stemi-misnomer`, `tb-litf-sgarbossa-criteria`, `tb-litf-wellens-syndrome`, `tb-ecg-blog-sgarbossa-criteria`, `tb-ecg-case-11-non-q-wave-mi-with-a-variant-of-wellens-syndrome`, `tb-ecg-case-55`, `tb-ecg-case-108`, `tb-ecg-case-120`, `tb-ecg-case-452-wellens-syndrome-lad-t-wave-pattern`, `tb-ecg-ecg-ecg-basics-second-degree-av-block-type-ii`, `tb-ecg-ecg-ecg-teaching-series-st-elevation-m-i-with-hyperacute`, `tb-ecg-ecg-hyperacute-t-waves-de-winter-t-waves`

### Dextrocardia / limb lead reversal / misplacement (technical) (17)
`dextrocardia-01`, `lead-misplacement-01`, `tb-litf-dextrocardia`, `tb-litf-ecg-limb-lead-reversal`, `tb-litf-lead-reversal-left-arm-right-arm`, `tb-litf-misplacement-of-v1-and-v2`, `tb-ecg-case-2-limb-lead-reversal`, `tb-ecg-blog-second-degree-av-block-with-left-bundle-branch-bloc`, `tb-ecg-case-19-dextrocardia`, `tb-ecg-case-139`, `tb-ecg-case-322-simultaneous-limb-left-right-arm-and-precordial`, `tb-ecg-case-352-kartagener-s-syndrome`, `tb-ecg-case-369-atrial-fibrillation-with-rapid-response-lafb-an`, `tb-ecg-case-389-right-left-arm-electrode-lead-reversal`, `tb-ecg-case-521-sinus-rhythm-with-limb-lead-reversal`, `tb-ecg-ecg-dextrocardia`, `tb-ecg-ecg-large-anterior-wall-m-i-and-effect-of-lead-reversal`

### Response to adenosine / dynamic manoeuvre / megacode vignette (17)
`svt-adenosine-01`, `tb-litf-a-subtle-sign-of-something-sinister`, `tb-litf-another-widow-maker`, `tb-litf-bundgaard-syndrome`, `tb-litf-cardiac-megacode`, `tb-litf-electrocardiographic-exigency`, `tb-litf-flummoxing-familial-fibrillation`, `tb-litf-puzzling-paroxysmal-palpitations`, `tb-litf-risky-rhythyms`, `tb-litf-seizures-somnolence-and-a-scary-ecg`, `tb-litf-sudden-syncope-at-soccer`, `tb-litf-the-paradoxical-alternative`, `tb-litf-troubling-tachycardia`, `tb-litf-who-s-afraid-of-the-big-bad-wolff`, `tb-litf-winter-is-coming`, `tb-ecg-case-3-conservative-management-with-nonsteroidal-analges`, `tb-ecg-case-161-cape-cod-camper`

### Torsades de pointes / polymorphic VT (not in PTB-XL) (16)
`torsades-01`, `tb-litf-hypocalcaemia-ecg-changes`, `tb-litf-hypomagnesaemia-ecg-changes`, `tb-litf-polymorphic-vt-and-torsades-de-pointes-tdp`, `tb-ecg-blog-polymorphic-vt`, `tb-ecg-case-40`, `tb-ecg-case-75`, `tb-ecg-case-76`, `tb-ecg-case-152`, `tb-ecg-case-159-torsade-de-pointes-type-polymorphic-ventricular`, `tb-ecg-case-248-digitalis-effect`, `tb-ecg-case-314-polymorphic-torsade-type-ventricular-tachycardi`, `tb-ecg-case-402-dofetilide-toxicity-and-torsades-de-pointes`, `tb-ecg-ecg-atrial-fib-to-cardiac-arrest`, `tb-ecg-ecg-ecg-basics-torsades-cardioverted`, `tb-ecg-ecg-ecg-basics-torsades-de-pointes`

### Mobitz II second-degree AV block (PTB-XL 2AVB only has Wenckebach and 2:1/3:1) (14)
`avb-mobitz2-01`, `tb-litf-av-block-2nd-degree-mobitz-ii-hay-block`, `tb-litf-av-block-2nd-degree-high-grade-av-block`, `tb-ecg-blog-second-degree-av-block-mobitz-type-ii`, `tb-ecg-blog-second-degree-avb-mobitz-type-ii`, `tb-ecg-blog-why-is-this-not-second-degree-avb-type-ii-and-no-hi`, `tb-ecg-case-200-sinus-tachycardia-with-mobitz-type-ii-second-de`, `tb-ecg-case-244-sinus-rhythm-with-mobitz-ii-av-block`, `tb-ecg-case-317-mobitz-ii-av-block`, `tb-ecg-case-453-mobitz-ii-av-block-with-intermittent-lbbb`, `tb-ecg-case-504-sinus-rhythm-with-mobitz-ii-infranodal-block-wi`, `tb-ecg-case-508-sinus-rhythm-with-mobitz-ii-av-block-and-lbbb`, `tb-ecg-case-519-mobitz-type-ii-second-degree-av-block`, `tb-ecg-blog-2nd-degree-sino-atrial-exit-block-mobitz-type-ii`

### Multifocal atrial tachycardia / wandering pacemaker (not coded in PTB-XL) (13)
`wandering-pacemaker-01`, `mat-01`, `tb-litf-ecg-in-chronic-obstructive-pulmonary-disease`, `tb-litf-multifocal-atrial-tachycardia-mat`, `tb-ecg-case-149-multifocal-atrial-tachycardia-mat`, `tb-ecg-case-346-multifocal-atrial-tachycardia-mat`, `tb-ecg-case-356-multifocal-atrial-tachycardia-mat`, `tb-ecg-case-364-multifocal-atrial-rhythm-wandering-atrial-pacem`, `tb-ecg-case-482-wandering-atrial-pacemaker-wap`, `tb-ecg-case-500-multifocal-atrial-tachycardia-rhythm-mat`, `tb-ecg-case-506-multifocal-multiform-atrial-tachycardia-mat`, `tb-ecg-case-511-multifocal-multiform-atrial-tachycardia-mat`, `tb-ecg-ecg-ecg-basics-multifocal-atrial-tachycardia`

### Drug toxicity (TCA / sodium-channel / BB / CCB / digoxin toxicity) (13)
`digoxin-toxicity-01`, `tca-overdose-01`, `sodium-channel-block-01`, `tb-litf-beta-blocker-and-calcium-channel-blocker-toxicity`, `tb-litf-carbamazepine-cardiotoxicity`, `tb-litf-digoxin-toxicity`, `tb-litf-quetiapine-toxicity`, `tb-litf-tricyclic-overdose`, `tb-ecg-case-31`, `tb-ecg-case-309-digitalis-toxicity`, `tb-ecg-case-340-digitalis-toxicity`, `tb-ecg-case-423-digitalis-toxicity`, `tb-ecg-ecg-wide-complex-bradycardia-in-digitalis-toxic-patient`

### Hypothermia / Osborn J-wave (not coded in PTB-XL) (12)
`hypothermia-osborn-01`, `tb-litf-ecg-motion-artefacts`, `tb-litf-hypothermia-ecg-changes`, `tb-litf-osborn-wave-j-wave`, `tb-ecg-case-285-systemic-hypothermia`, `tb-ecg-case-319-systemic-hypothermia`, `tb-ecg-case-337-systemic-hypothermia`, `tb-ecg-case-422-systemic-hypothermia`, `tb-ecg-case-479-systemic-hypothermia`, `tb-ecg-case-483-dofetilide-and-atenolol-drug-rx`, `tb-ecg-case-489-hypothermia`, `tb-ecg-ecg-osborn-waves`

### Pulmonary embolism / S1Q3T3 / RV strain (not coded in PTB-XL) (12)
`pe-s1q3t3-01`, `tb-litf-ecg-changes-in-pulmonary-embolism`, `tb-litf-right-ventricular-strain`, `tb-ecg-blog-sudden-shortness-of-breath-pulmonary-embolism`, `tb-ecg-case-32`, `tb-ecg-case-69-acute-pulmonary-embolism`, `tb-ecg-case-77`, `tb-ecg-case-146`, `tb-ecg-case-153-pulmonary-artery-thrombectomy-for-massive-pulmo`, `tb-ecg-case-213-acute-asthmatic-exacerbation`, `tb-ecg-case-304-pulmonary-hypertension`, `tb-ecg-case-451-recurrent-extensive-pulmonary-emboli`

### Sinus pause / arrest / SA exit block / sick sinus syndrome (not coded in PTB-XL) (11)
`sinus-pause-01`, `sa-exit-block-01`, `sick-sinus-01`, `tb-litf-sinoatrial-exit-block`, `tb-litf-sinus-node-dysfunction-sick-sinus-syndrome`, `tb-ecg-blog-sick-sinus-syndrome`, `tb-ecg-blog-sick-sinus-syndrome`, `tb-ecg-blog-sss-sick-sinus-syndrome`, `tb-ecg-case-82`, `tb-ecg-case-221-sinus-rhythm-with-intermittent-2-1-sa-block`, `tb-ecg-ecg-ecg-basics-sinus-pause-sinus-arrest`

### Benign early repolarization (not specifically coded in PTB-XL) (8)
`early-repolarization-01`, `benign-early-repol-ischemia-01`, `tb-litf-benign-early-repolarisation`, `tb-ecg-case-122`, `tb-ecg-case-130-normal-variant-early-repolarization`, `tb-ecg-case-313-normal-variant-early-repolarization`, `tb-ecg-case-380-benign-early-repolarization-variant`, `tb-ecg-ecg-early-repolarization`

### Ventricular fibrillation / ventricular flutter (not in PTB-XL) (8)
`vfib-01`, `tb-litf-ventricular-fibrillation-vf`, `tb-litf-ventricular-flutter`, `tb-ecg-case-247-ventricular-fibrillation-ventricular-flutter`, `tb-ecg-ecg-acute-anterior-m-i-and-ventricular-fibrillation`, `tb-ecg-ecg-ecg-basics-ventricular-fibrillation`, `tb-ecg-ecg-ecg-basics-ventricular-fibrillation-converted-with-d`, `tb-ecg-ecg-ecg-basics-ventricular-fibrillation-seen-in-twelve-l`

### Endocrine / CNS / myocarditis / congenital pattern (not coded in PTB-XL) (8)
`tb-litf-hyperthyroidism-ecg-changes`, `tb-litf-hypothyroidism-ecg-changes`, `tb-litf-myocarditis-ecg-changes`, `tb-litf-raised-intracranial-pressure-ecg-changes`, `tb-ecg-case-62`, `tb-ecg-case-115-transposition-of-the-great-arteries-tga`, `tb-ecg-case-194-hyperthyroidism`, `tb-ecg-case-211-all-of-the-above-are-possible`

### Ashman / fusion / Dressler beat (not coded in PTB-XL) (7)
`tb-litf-ashman-phenomenon`, `tb-litf-fusion-beats-dressler-beat`, `tb-ecg-blog-nonsustained-vt`, `tb-ecg-case-144`, `tb-ecg-case-165-normal-ventricular-pacemaker-function-with-vent`, `tb-ecg-case-396-atrial-fibrillation-with-rbbb-aberrancy-ashman-`, `tb-ecg-ecg-sinus-rhythm-with-left-bundle-branch-block-pvcs-and-`

### Right-ventricular infarction (requires right-sided V4R not in PTB-XL) (6)
`rv-infarction-01`, `tb-litf-right-ventricular-infarction`, `tb-ecg-ecg-acute-inferior-wall-m-i-with-right-ventricular-m-i-a`, `tb-ecg-ecg-inferior-wall-m-i-with-right-ventricular-m-i`, `tb-ecg-ecg-inferior-wall-m-i-with-right-ventricular-m-i`, `tb-ecg-ecg-teaching-series-112213-inferior-posterior-wall-m-i-w`

### ECG artifact (tremor, AC mains, motion, pseudo-flutter) (6)
`tremor-artifact-01`, `ac-interference-01`, `motion-artifact-01`, `pseudo-flutter-01`, `tb-ecg-case-45-parkinson-s-disease-with-baseline-tremor-artifac`, `tb-ecg-case-48`

### Brugada syndrome/pattern (not coded in PTB-XL) (5)
`brugada-01`, `tb-litf-brugada-syndrome`, `tb-ecg-case-375-brugada-type-pattern-drug-induced`, `tb-ecg-ecg-brugada-pattern`, `tb-ecg-blog-brugada-pattern`

### ARVC / ARVD / epsilon wave (not coded in PTB-XL) (5)
`arvc-01`, `tb-litf-arrhythmogenic-right-ventricular-dysplasia-arvd`, `tb-litf-epsilon-wave`, `tb-ecg-case-305-arrhythmogenic-right-ventricular-dysplasia-card`, `tb-ecg-case-411-arrhythmogenic-right-ventricular-cardiomyopathy`

### Paediatric / toddler / juvenile ECG variant (PTB-XL is adult cohort) (5)
`juvenile-t-01`, `tb-ecg-ecg-ecg-basics-sinus-tachycardia-in-a-toddler`, `tb-ecg-ecg-pediatric-ecg-one-month-old-infant`, `tb-ecg-ecg-supraventricular-tachycardia-in-pediatric-patient-wi`, `tb-ecg-blog-ecg-of-a-3-yo-boy-is-it-normal`

### No clean PTB-XL SCP statement match for lesson finding (5)
`tb-litf-hyperkalaemia-ecg-changes`, `tb-ecg-case-206-renal-failure`, `tb-ecg-case-493-normal-variant`, `tb-ecg-ecg-av-block-with-changing-pr-intervals`, `tb-ecg-ecg-omi-with-dominant-circumflex-artery`

### Ventricular escape / idioventricular rhythm (not coded in PTB-XL) (3)
`ventricular-escape-01`, `tb-litf-ventricular-escape-rhythm`, `tb-ecg-ecg-ecg-basics-sinus-rhythm-with-complete-av-block-and-v`

### Short QT syndrome (not coded in PTB-XL) (3)
`short-qt-01`, `tb-litf-short-qt-syndrome`, `tb-ecg-case-67`

### Pre-excited AF / antidromic AVRT (not coded in PTB-XL) (2)
`avrt-antidromic-01`, `tb-litf-atrial-fibrillation-flutter-in-pre-excitation`

### CPVT (not in PTB-XL) (1)
`cpvt-01`

Deps: [[AI Control Center]] (ecg cap 10/day) · [[Infra]] R2.
