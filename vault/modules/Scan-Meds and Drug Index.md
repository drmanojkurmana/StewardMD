---
tags: [module, clinical]
status: live
flag: default-on
---
# Scan-Meds and Drug Index

Drug Interactions screen: search the drug index, type/paste a list, **scan a prescription/case sheet**,
or import from Ward Sync → interaction/duplicate/QT/renal/bleeding checks.

## Key files
- `medlist.js` (`window.MEDLIST`) — the list UI, `scanExtract()`, `parseEntry`/`resolveGeneric` (mapping), `normalizeScanRow`
- `kb/ai/drug-fuzzy.js` (`window.DrugFuzzy`) — OCR/handwriting near-miss → generic
- `functions/api/ai/[[path]].js` `/vision` — cloud OCR (text mode from on-device OCR, or image mode)
- `MEDDRUGS._list` — the drug DB · `INTERACTION_RULES` · `ASP_DRUGS`

## The scan flow (gold1047 fix)
1. **On-device OCR first** (iOS Apple Vision `SMD_NATIVE.ocr`, image stays local) → scrubbed text → `/vision` text mode.
2. **No on-device OCR (Android) or it fails** → cloud image OCR: `SMD_AI.vision(image)` → `/vision` image mode.
3. OCR names → `resolveGeneric`: exact/brand, else **[[drug-fuzzy]]** at MEDIUM confidence (clinician confirms) → editable review rows.

## Fixes (2026-07-30)
- Android was on-device-OCR-**required** (iOS-only plugin) → instant "could not read (0.0s)". Now cloud-image fallback.
- iPhone mapped wrong: `/vision` used the global model = `gemini-3.5-flash-lite` (weak OCR). Now pinned to a strong `VISION_MODEL` — see [[Decisions]].
- Handwriting near-miss ("Atorvastain"→atorvastatin) → drug-fuzzy.

## Drugs Database A-Z browse (2026-08-22)
- `api.js` (`window.MEDDB`, `#dbOverlay`) used to land on a bare search box ("Type at least 3 letters…")
  and read as empty. It now lands on an **A-Z browse of molecule names** (composition only, no brands).
- Served by a NEW worker endpoint `GET /compositions?letter=&limit=&offset=` (`worker/src/index.js`):
  index-ranged on `idx_drugs_comp` (both case ranges, so no full-table LIKE scan), `NOT LIKE '%(%'`
  drops the per-strength variants ("Amoxycillin (500mg)") and keeps the molecules + combos, 24h TTL.
- Second browse tab **By class** (mechanism/class, the way a doctor groups drugs): endpoints
  `GET /classes` (index of `action_class` + molecule counts) and `GET /class?name=` (molecules in one
  class). `action_class` is the mechanism column — "Cephalosporins: 1st generation", "Beta blocker-
  Cardioselective", "Calcium channel blockers- Dihydropyridines (DHP)"; `chem_class` is the chemical
  family and is NOT used for browsing. Coverage is good but not total (a few molecules have NULL
  action_class, e.g. Metoprolol at the time of writing) — those simply don't appear under a class.
- **Needs `wrangler deploy` of `stewardmd-api`**, plus (for class-page speed) one D1 index:
  `wrangler d1 execute stewardmd-prod --remote --command "CREATE INDEX IF NOT EXISTS idx_drugs_action ON drugs(action_class);"`
  Until deployed, BOTH browse tabs degrade to the on-device formulary (`MEDDRUGS._list`, grouped by
  its own `cls` labels), marked "offline list". Test: `test/run-drugs-az.mjs`.

## The bundled monograph library became searchable (2026-09-25, BUG-002)

QA searched **Cefiderocol** and got "No drugs match" although we ship a full authored monograph for
it. Three separate things were true, and only the third was the real fault:

1. The worker's `/search` runs `drugs_fts JOIN drugs`, i.e. the Indian **brand** catalogue. A molecule
   nobody sells here has no row, so the server can never find it. `worker/scripts/import_gold_to_d1.mjs`
   has its own hardcoded list of 68 such molecules, Cefiderocol among them.
2. `/monograph` answers `found:false` for **everything**, including Amoxicillin: the `monographs` table
   was never loaded in prod. Verified against `https://api.stewardmd.in` directly.
3. `api.js` `goldFor()` reads `window.SMD_GOLD_MONOGRAPHS`, sourced from `data/gold-monographs.js`.
   **That file has never existed in this repo** (no git history for it), so `goldFor()` always returned
   null and was dead code. The only client fallback left was `MEDDRUGS.searchIndex`, which knows
   **109 molecules**.

The data was never missing. `data/offline-clinical.json.gz` already held 1,541 molecules with full
gold records and `offline-clinical.js` already rendered them. Nothing could **search** them.

### What now ships
- `data/clinical-index.js` (`window.SMD_CLINICAL_INDEX`, 1,645 molecules, 331 KB) — name, class and
  the full tag list, nothing else. Loaded lazily by `offline-clinical.js` on the first search, so
  searching costs 331 KB rather than the 6 MB bundle. Built by `scripts/build-clinical-index.mjs`
  FROM the shipped gz, so the index can never list a molecule the app cannot then open.
- `data/clinical-supplement.json.gz` (104 molecules, 271 KB) — authored gold records that were in **no**
  bundle, because the bundle is keyed by the SQL `composition` string while `worker/data/gold/` is keyed
  by `generic`. Among them **Atropine sulfate, Enoxaparin sodium, Clopidogrel bisulfate, Caspofungin
  acetate, Fludrocortisone acetate**. Built by `scripts/build-clinical-supplement.mjs`; merged UNDER the
  bundle at load, so a bundled record always wins. Optional: if the fetch fails the app is exactly as before.
- `SMD_OFFLINE_CLINICAL.search(q, limit)` — what `api.js` calls.
- `api.js` `goldSearch()` / `goldHitsHTML()` / `exactish()`: a "Clinical monographs" section appended
  when the server returns nothing, and (for an exact or prefix name match only) when it returns
  something that does not include the molecule the doctor typed.

### Gotchas
- **`goldFor()` / `SMD_GOLD_MONOGRAPHS` in api.js is still dead code.** It was left alone rather than
  deleted in the same change; the working path is `SMD_OFFLINE_CLINICAL`. Remove it or build the file.
- The supplement leaves ~68 salt-form pairs visible as two rows ("Atropine" and "Atropine sulfate").
  Deliberate: collapsing on a salt suffix would also merge Calcium Acetate / Chloride / Gluconate,
  which are different products. Two accurate rows beats one hidden monograph.
- `test/serve.mjs` now falls back to `data/` for a root-level request, because `build-www.sh` copies
  these payloads to the bundle root. Before this, every UI test 404'd the gz and silently ran with the
  offline clinical library switched off.
- `build-www.sh` must copy both new files, or the phone 404s them.
- Tests: `test/clinical-index.test.mjs` (15), `test/run-drug-gold-ui.mjs` (browser, search + open).

## Gotchas
- `resolveGeneric` matches the CLINICAL layer — `normIngredient` before grouping (product vs clinical). Compositions bake strength inline.
- run-drug-index / run-maik-explain unreliable in sandbox.
Deps: [[AI Control Center]] (ocr cap) · [[Medical Knowledge Base]].

## Single drug lookup surface (2026-09-10)
- Removed the separate Drug Doses overlay. Drugs Database (`MEDDB`) is the single browse/dosing module.
- `MEDDRUGS.openList/close` remain compatibility redirects for existing callers (including Oncology). Shared formulary data, matching, detail helpers, offline fallback, and Drug Interactions remain available.

## Drug Interactions review (2026-09-25, branch codex/drug-interactions-medapi-openmed)
- `ddi-catalog.js` routes interaction search through both existing MEDAPI methods, preserving offline DB wrappers. Local vocabulary/fuzzy suggestions appear immediately; remote requests are debounced and bounded. Confirm spelling suggestions explicitly.
- `medlist.js` now preserves a medicine when Edit is cancelled, requires explicit fuzzy confirmation in typed/pasted entries, restores eager interaction rules, shows progress/error feedback, and rejects prefix-only automatic brand mapping.
- `interactions.js` enumerates all distinct matching product sets per rule. Verified browser example: warfarin + ibuprofen + naproxen now shows both warfarin pairs rather than only the first.
- Per-card severity pills and colored edge bars removed at owner's request. Subtle glows, textual section headings, and severity in clinical details remain.
- The optional OpenMed button in paste review uses a pinned, verified PharmaDetect pack defined in `ddi-catalog.js`; it does not enable the separate global disease/grounding flags. Exact upstream model SHA/revision and all artifact hashes are pinned. Download only on tap. NER identifies candidate names, not doses, negation, or interaction severity. Results start unchecked; clinician review required.
- Real PharmaDetect weights ran through the browser WASM runtime and extracted metformin + atorvastatin from synthetic text. This is a functional smoke check, not a clinical accuracy benchmark or phone performance validation.
- Patient-context rules remain unwired in this standalone screen; wording now states this honestly. Catalogue coverage is not interaction coverage.
- ARTEMIS device QA blocked: missing provider key and no active Android device. Do not claim native release validation.

### 2026-09-25 coverage audit and GLP-1 repair

- Added a label-sourced tirzepatide × GLP-1 rule using the curated runtime tag, including semaglutide and liraglutide. Direct source and evidence are displayed in Clinical details.
- Browser audit: 257 EPC duplicate rules are intentionally excluded by the browser engine; 70 rules are eligible there. Retain all 327 source rules and both consumers' original classifications because WardSynq also consumes the JSON pack. The browser and WardSynq assets have pre-existing differences; do not overwrite one with the other. No claim of 327 active browser rules is made.
- Removed the ingredient-overlap suppression between distinct products; distinct assignment already prevents self-matching. Shared ingredients must not suppress an independent warfarin/NSAID finding.
- Empty results explicitly start with “Safety not established”. Moderate/monitor findings are grouped as “Review required”, not permission to coadminister with monitoring.
- Audit limitations: 69 existing rules lack direct source URLs, 33 curated classification tags are not referenced by class rules (some have generic-specific rules), patient-context inputs remain unwired, and single-product internal interactions are outside distinct-product matching. Existing signoff validation reports 19 high-severity rules without a signed entry when reconstructed from committed sources. These are pre-existing provenance gaps; no reviewer approval was invented.
- Verification: 81 existing focused unit checks pass after integrating current main; browser interaction harness passes; manual browser review of semaglutide + tirzepatide shows the new label warning. ARTEMIS unavailable; no new test files authored. This is not comprehensive clinical validation.

### Open-source coverage audit (2026-09-25, codex/ddi-coverage-audit)
- Includes 3,583 names across runtime, formulary and offline index. 2,840 names have no active browser rule participation; 73 browser-eligible rules out of 330 source rules. Counts are names, not unique ingredients or clinical sensitivity.
- Added semaglutide/other-GLP-1 and semaglutide/tirzepatide/insulin-secretagogue label rules. Overlapping GLP-1 findings preserve both sources in one card. New per-ingredient no-rule warnings distinguish recognition from coverage.
- `scripts/interactions/audit_coverage.mjs` inventories all names/rules and extracts a review queue from 1,634 existing interaction monographs: 8,868 mentions lack an eligible pair rule. Mentions may be negative, conditional or intended combinations; never automatically import them as findings.
- `collect_label_evidence.py` collects bounded label candidates with provenance. `sync_curated_rules.py` updates explicit reviewed rule IDs without overwriting either consumer's class map.
- Existing browser/WardSynq drift and recorded sign-off gaps remain. No exhaustive clinical benchmark, external-engine parity or native validation is claimed. Owner requested open sources only and existing tests/browser checks while ARTEMIS is unavailable.

## Belzutifan added from the FDA label (2026-10-10)
Owner supplied the WELIREG label (NDA 215383, rev 02/2024) and asked for it in the drug index.
- `worker/data/gold/Belzutifan.json`: authored from the label text only (indications, 120 mg once daily and the 80/40 mg reductions,
  anemia and hypoxia modification table, boxed embryo-fetal warning, CYP3A4 and hormonal-contraceptive interactions, UGT2B17/CYP2C19
  poor-metabolizer exposure and the Asian prevalence figures, LITESPARK-004/-005 results). Same key set as the other gold records.
  Not in the bundle (bundle is keyed by SQL composition), so it ships through `data/clinical-supplement.json.gz` (52 molecules now)
  and `data/clinical-index.js` (1,593), both rebuilt with `scripts/build-clinical-supplement.mjs` / `build-clinical-index.mjs`
  (diff checked: exactly one molecule added). `offline-clinical.js` cache tokens bumped (sup3, idx6).
- A molecule with no Indian brand has no D1 row, so the server `/search` will not return it; the offline library does. To make the
  server list it too, add it to the hardcoded list in `worker/scripts/import_gold_to_d1.mjs` and re-import (needs a `wrangler` deploy).
- Test: `test/run-drug-gold-ui.mjs` searches "Belzutifan" and "belzut" and opens the monograph (dose, boxed warning, mechanism).
- **Coverage gap (same day audit):** `drug-lexicon.js` recognises 2,233 generics but the offline index holds 1,593 molecules. Checking 190
  recent drugs by hand found ~170 with no monograph (oral oncology kinase/PARP/BCL2 agents, new anti-infectives, new neuro agents, ADCs and
  bispecifics). A label-sourced batch is the fix; do NOT write doses from memory.

## Blinatumomab added from the FDA label (2026-10-20)
Owner screenshots: trastuzumab opens the polished monograph, blinatumomab a lowercase sparse raw-label dump (2 Quick Facts,
blank preg/lact, renal/hepatic and PK cards) with the registered mechanism scene nowhere surfaced.
- Root cause was data, not the renderer: no authored `worker/data/gold/` record existed, so `offline-clinical.js`
  fell back to the verbatim `data/fda-labels/blinatumomab.json` as `gold`. The template then printed em dashes for
  every missing field, and the index row stayed lowercase with no class/tags. A second, generic cause: `figCard()`
  in `api.js` renders synchronously while the figure registry loads async, so on a cold open the Play card usually
  never appeared for ANY figured drug.
- `worker/data/gold/Blinatumomab.json`: authored from the DailyMed BLINCYTO label text only (setid
  38b482a8-960b-4591-9857-5031ecb830aa, Apr 22, 2026): 3 labeled indications, weight/BSA step dosing with the
  9-to-28 mcg/day R/R step-up, grade-based CRS/ICANS hold-restart rules, boxed CRS + neurotoxicity warnings,
  benzyl-alcohol neonatal caution, intrathecal CNS prophylaxis. Same key set as the other gold records; the full
  23-section label rides along verbatim as the lower expandable reference. No invented facts; unknowns stated plainly.
- Ships through `data/clinical-supplement.json.gz` (53 molecules now) and `data/clinical-index.js`, both rebuilt;
  `offline-clinical.js` tokens bumped (sup4, idx15); `index.html` and `sw.js` cache markers bumped. The index row is
  now title-cased with class and the Blincyto tag, so the title, chips and brand search all work.
- Renderer change (generic, no blinatumomab exception): `api.js` keeps the sync `figCard()` and adds `figCardLate()`,
  which re-checks `SMD_FIG` once the registry is ready and inserts the same Play card above the monograph. Every
  figured drug benefits on cold open.
- Derived files rebuilt: `data/neo/monograph-neonatal.json` (15 verbatim benzyl-alcohol neonatal statements) and
  `data/dose-rules.json.gz` (perm2 rows, parser round-trip clean).
- Tests: `test/drug-blinatumomab.test.mjs` (7: sections, no placeholder dashes, verbatim label, label-accurate numbers,
  index/supplement wiring, scene resolution); `test/run-drug-gold-ui.mjs` searches "Blinatumomab"/"blinatum"/"Blincyto",
  opens the monograph (brand, dose, CRS/ICANS/CD19/CD3, Mechanism + Full FDA label sections, no em dash, title case),
  waits for the late Play card, taps it and asserts the standard viewer opens; fit-check loop covers the new monograph.
- Server parity: no D1 row (no Indian brand), so the server only learns it from the hardcoded
  list in `worker/scripts/import_gold_to_d1.mjs` — Blinatumomab is now entry 69 there. Taking effect needs the
  SQL re-import (`node worker/scripts/import_gold_to_d1.mjs`, then `node worker/scripts/execute_batch_d1.mjs`
  against prod D1) plus the path-filtered `deploy-worker.yml` run on merge to `main` (environment-gated
  approval). Until then `/structured?name=Blinatumomab` answers `found:false` on the server while the app
  opens the full monograph offline; no production data was touched from this agent.

## "No drugs match" for molecules with no Indian brand (2026-11-27, Oxandrolone report)

Owner searched **Oxandrolone** and got "No drugs match". It has no Indian brand (server `/search` is the brand
catalogue) and no record in `data/clinical-index.js`, yet the Turner syndrome and cachexia lessons mention it.
A sweep of `prep/` + `kb/reference` against the DailyMed generic-name list and NLEM 2022 found ~190 such molecules.

- **Label monographs added** to `data/fda-labels/` by `scripts/build-fda-monographs.py` (DailyMed, then openFDA);
  Health Canada product monographs by `scripts/build-hc-monographs.py` for the ones with no US label.
  Molecules with no label anywhere (withdrawn or never marketed in the US/Canada) stay absent: no invented records.
- **Builder fixes** (`build-fda-monographs.py`): the first DailyMed hit is no longer trusted. The SPL document type
  must be a human label (`HUMAN_DOC_TYPES`): LUTALYSE (dinoprost) and CYDECTIN (moxidectin) are cattle labels with
  nothing in the title to say so. Older labels whose sections are all "SPL unclassified" are read by section title
  (`TITLE_CODES`, ZANOSAR-era SPLs). openFDA refuses combination products (riboflavin returned "Multivitamin with
  Fluoride") except `COMBO_ONLY` molecules sold only in a combination (bictegravir, atoltivimab, nirmatrelvir), and
  refuses homeopathic potencies ("30C", HPUS). `PINNED` holds hand-checked setids the title matcher cannot parse
  (Tretten, Advate, Paxlovid). Salt words gained lysine/meglumine.
  `build-hc-monographs.py` needs `pip install pymupdf`; without it every PDF fails silently as "failed".
- **Health Canada builder fixes** (`build-hc-monographs.py`): the PDF was fetched as `pdf.hres.ca/dpd_pm/<DIN>.PDF`.
  The PM number is NOT the DIN: most DINs 404, and some return ANOTHER drug's monograph (HONVOL's DIN fetched
  PRISTIQ, TUBOCURARINE's fetched Sandoz Omeprazole, DIPHTHERIA ANTITOXIN's fetched gliclazide). Now `pm_urls()`
  reads the real link from the DPD product page, never guesses, and `names_molecule()` refuses a monograph whose
  indications/dosage do not name the molecule or brand. Numbered headings ("1 INDICATIONS") and the table of
  contents (keep the longer body) are handled. All four records the old builder had committed were the wrong drug
  and were live in the app: bendroflumethiazide showed paroxetine, reserpine pantoprazole, sulfisoxazole memantine,
  thrombin dasatinib. They were deleted; neither DailyMed nor the fixed HC builder has a correct label for them.
- **Synonyms** (`build-clinical-index.mjs` `EXTRA_ALIASES`): INN/BP/abbreviation names keyed to the exact row
  (benzylpenicillin, calcium folinate, desferrioxamine, GTN, 5-FU, 6-MP, thiamazole, leuprorelin, zoledronate, ...).
  A key with no row is warned and ignored. The generated search also matches with separators removed
  ("cotrimoxazole") and retries British spellings (sulph, aluminium, oestr, haem) when nothing matches.
- **Empty state** (`api.js` `emptyHTML`): says the molecule is in neither the Indian brand list nor the monograph
  library and may not be marketed in India, instead of a bare "No drugs match".
- Tokens: `IDX_VER` idx16, `api.js` `-empty1`, `offline-clinical.js` `idx16`.
- Tests: `test/clinical-index.test.mjs` (synonyms, separators, label rows), `test/fda-label-match.test.mjs`
  (animal doc type, titled sections, lysine/meglumine), UI `test/run-drug-missing-ui.mjs` (Playwright).
- Environment: the build needs `dailymed.nlm.nih.gov`, `api.fda.gov`, `health-products.canada.ca`, `pdf.hres.ca`
  (the cloud "stewardmd" environment allows them).

### Every catalogue molecule (2026-11-27, owner: "all drugs should have the monograph")
- Measured against `GET /compositions` (all letters, curl; Python's UA gets a Cloudflare 403): 2,979 compositions,
  1,710 distinct molecules after splitting on "+" and "/" the way `offline-clinical.js splitCombo` does.
- Before: 204 molecules had no monograph. Fixed by catalogue-spelling aliases in `EXTRA_ALIASES` (Tazobactum,
  Vitamin B6, Potassium Clavulanate, Soluble Insulin, Nph, Mecobalamin, ...) and 34 more label records (mostly US
  OTC Drug Facts: antacids, sunscreens, menthol, camphor; Novocain, Paragard refused as the wrong product).
- After: 1,565 of 1,710 covered; 2,775 of 2,979 compositions fully covered. The ~145 left have NO US or Canadian
  label: nutraceuticals, excipients, enzymes, herbals, India-only drugs (oxetacaine, etofylline, centbucridine,
  arterolane, sulfamethopyrazine), withdrawn drugs (phenylpropanolamine, ticarcillin, phenformin). Gap list:
  regenerate with the method above.
- Builder guard: a label record with no Indications/Dosage/Purpose is refused ("Ammonium Muriaticum" came back empty).

### Drafts for the rest (2026-11-27)
- 126 StewardMD-authored draft monographs in `data/authored/` (flag `smd_drug_drafts`, default OFF) cover the molecules with no
  US/Canadian label. With drafts on: 1,707 of 1,710 catalogue molecules and 2,977 of 2,979 compositions have a monograph;
  with drafts off: 1,571 and 2,778. Decision and the skipped EU/UK step: [[Decisions]] 2026-11-27.
- `offline-clinical.js resolveOne()`: every component of a combination now resolves bundle -> index alias -> label/draft file.
  Before, components were bundle-only, so "Piperacillin + Tazobactum" lost its Tazobactum section and label-only components showed nothing.
- `build-www.sh` copies `data/authored/`. Tokens: `IDX_VER` idx17, `LABEL_VER` lbl3, `api.js -empty3`, sidebar `-drugdraft1`.
- UI test `test/run-drug-missing-ui.mjs` covers drafts hidden/shown, banner, and the Tazobactum combination.

### Richer drug page: `smd_mono_plus` (2026-12-13, owner: "make ours better than DermKobo's")
- `drug-mono-plus.js` (`window.SMD_MONO_PLUS`), flag `smd_mono_plus` default ON; off with `"0"` or `?monoplus=0`, and then
  every helper returns "" so `api.js` renders exactly as before. All `api.js` hooks are guarded by `SMD_MONO_PLUS.on()`.
- `goldHTML(g, opts)`: each section gets `data-sec` (keys from `secKey(title)`); inserts the boxed card after the draft banner,
  Strengths after Quick Facts, screening + infusion + lab calendar after Administration, the unchecked note before References.
- New optional gold fields (filled only from the FDA label): `boxed`, `forms`, `screening`, `infusion`, `labcal`, `verify`.
  Fallbacks: boxed from `BOXED WARNING - ` pearls, else the label's Boxed warning (all-caps headings skipped, shouted text
  sentence-cased); Strengths from the label's Dosage forms and strengths, else Indian brand form + pack (`st.brands`).
- Header: badges filled after the record loads (`fillBadges`), Save button, Check interactions (adds the drug to
  `MEDLIST` once, opens `MEDDRUGS.openInteractions()`, lifts `#miOverlay` to z 1100 via `body.mp-ix-top`; `#miClose` drops it).
- Jump bar is sticky inside `#dbBody`; chips scroll the nearest scrolling ancestor; `.gd-h` taps toggle `gd-folded`.
- Store: `smd_drug_saved`, `smd_drug_recent` (12 max, newest first, case-insensitive de-dup). Drugs home shows `#dbShelf`
  above the A-Z browser, hidden while a search is typed.
- Tests: `test/drug-mono-plus.test.mjs` (fixture `test/fixtures/mono-plus-fixture.json`, "Testumab"),
  `test/run-drug-mono-plus-ui.mjs` (Playwright, 390x844). Tokens: `drug-mono-plus.js?v=monoplus1`, `api.js -monoplus1`, sw `-monoplus1`.

- **20 skin drugs moved from label-only to full monographs** (same day): Abrocitinib, Ritlecitinib, Upadacitinib, Deucravacitinib,
  Crisaborole, Dupilumab, Tralokinumab, Lebrikizumab, Nemolizumab, Tapinarof, Ixekizumab, Bimekizumab, Brodalumab, Spesolimab,
  Certolizumab Pegol, Guselkumab, Risankizumab, Tildrakizumab, Ustekinumab, Clascoterone. Written from `data/fda-labels/*.json` only
  (DailyMed/openFDA were unreachable from the build sandbox); the label rides along verbatim. New gold files need `git add -f`
  (`worker/.gitignore` ignores `data/`, existing ones are tracked).
- `scripts/monograph-grounding.mjs`: every number+unit in dosage, boxed, forms, screening, infusion and labcal must appear in the
  record's own verbatim label (or be listed in `verify.unchecked`). CLI over `worker/data/gold`; `test/monograph-grounding.test.mjs`
  runs it over every record that has `verify`.
- Synonym rows: an `EXTRA_ALIASES` synonym of a full record now blocks the label-only row of that name, so "cyclosporine" opens
  Ciclosporin (also collapsed: "epoetin alfa", "lignocaine"). Index 2,503 rows; supplement 73 molecules (551 KB, the verbatim labels).
- Rebuilt: supplement, index, `data/neo/monograph-neonatal.json` (+7 drugs), `data/dose-rules.json.gz`. Tokens: sup5, idx18, dr2,
  `offline-clinical.js -idx18-...-monoplus1`, `dose-calc.js -dr2`, `dutypack-core.js -monoplus1`.
- Not run here: the Playwright UI test (no browser in the sandbox; a jsdom check of the same flows passed). Layout on the phone
  (sticky jump bar, lab calendar swipe at 390 px, dark mode) still needs a look.
