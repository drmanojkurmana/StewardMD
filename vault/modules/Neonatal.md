---
tags: [module, clinical, neonatal]
---
# Neonatal layer

One NICU workspace: a baby record pinned on every screen and ten tools that read it. Built 2026-09-30
from the owner's plan ("StewardMD Neonatal Layer: Build and Polish Plan", Claude Docs) on branch
`feat/neo-layer`, recovery tag `pre-neo`. **Nothing here is clinically approved** (it ships ON as Beta by owner decision): every data file is
`review.status: "ai_drafted"` and every screen shows a Draft badge.

## Flags + default
- `smd_neo` master, **DEFAULT ON under a Beta label** (owner 2026-10-01: "Make it default on for everyone
  under beta label"; built default OFF on 2026-09-30). BETA on the Home tile and the hub header, Draft
  badges on every data screen. Off per device: Settings > Experimental Features > "Neonatal layer (Beta)",
  `?neo=0`, or `localStorage.smd_neo = "0"`. Registry: `neo-flags.js` (`SMD_NEO_FLAGS`).
- Per-feature (default ON, effective only with the master on; `?neo_<name>=0` or
  `localStorage.smd_neo_<name> = "0"`): `dose`, `prep`, `inf`, `fluids`, `growth`, `bili`, `scores`, `ref`,
  `proc`, `tdm`.
- Off: `neo-flags.js` is the only file that loads (it injects the rest when the flag is on). No Home tile,
  no search hit, no neonatal calculators, dose-calc.js behaves exactly as before.
- On (the default): a neonate in dose-calc.js sees neonatal rows only ("No neonatal dose on file. Do not
  extrapolate." when none), for every user.

## Key files
| File | Global | What |
|---|---|---|
| `neo-flags.js` | `SMD_NEO_FLAGS` | flags + loader for the other neo files (`VER` = the `?v=` token) |
| `neo-patient.js` | `SMD_NEO`, `SMD_NEO_ENGINE` | baby record (memory only) + the ONE band matcher (`context`, `matches`, `condText`) |
| `neo-hub.js` | `SMD_NEO_HUB` | overlay `#neoHub` (z 10040, under `#doseCalc` 10050), tool registry, data loader, Draft badge, source line, second check, Copy/Print |
| `neo-dose.js` | `SMD_NEO_DOSE` | Phase 1 bands, tenfold guard; drug search over every monograph (`entries()`, status calc / mono / info / none); renders the block dose-calc.js embeds |
| `neo-prep.js` | `SMD_NEO_PREP` | Phase 2 vial choice, reconstitution, draw-up, vial count |
| `neo-infusions.js` | `SMD_NEO_INF` | Phase 3 mcg/kg/min <-> mL/h (app.js `INFUSION_DRUGS` untouched) |
| `neo-fluids.js` | `SMD_NEO_FLUIDS` | Phase 4 GIR, day-of-life volumes, bag builder; registers `neo_gir`, `neo_fluid_dol` in calculators.js |
| `neo-growth.js` | `SMD_NEO_GROWTH` | Phase 5 INTERGROWTH-21st, WHO (reuses `SMD_KITS._growth`), velocity, CDC milestones, reflexes |
| `neo-bili.js` | `SMD_NEO_BILI` | Phase 6 bilirubin plotter (AAP 2022 >= 35 wk, NICE CG98 all gestations) |
| `neo-scores.js` | `SMD_NEO_SCORES` | Phase 7 scores registered into calculators.js (category Neonatology) from `scores.json` |
| `neo-ref.js` | `SMD_NEO_REF` | Phase 8 reference values by age band |
| `neo-proc.js` | `SMD_NEO_PROC` | Phase 9 UVC/UAC, ETT, PICC, LP, exchange; step guides in `kb/clinical-protocols/neonatal-*.json` |
| `neo-tdm.js` | `SMD_NEO_TDM` | Phase 10 vancomycin two-level AUC, neonatal gentamicin levels, Hartford (reference only) |
| `data/neo/*.json` | | the clinical data; `data/neo/README.md` is the schema |
| `data/neo/monograph-neonatal.json` | | newborn statements copied verbatim from our monographs (`worker/data/gold`) by `scripts/neo/build-monograph-neonatal.mjs`; skipped by `validate.mjs`, checked by `test/neo-monograph.test.mjs`. Rebuild after a monograph changes |
| `data/neo/sources.json.gz` | | provenance snapshots, ONE packed file (`{name.txt: text}`); loose `data/neo/sources/*.txt` from snap.py are gitignored and folded in with `validate.mjs --pack`. Not shipped by build-www, 404 on the web |
| `scripts/neo/snap.py`, `scripts/neo/validate.mjs` | | fetch a source snapshot; enforce "every number is in its quote" |

Touch points outside the neo files: `dose-calc.js` (neonate path), `workspaces.js` ("per paediatric formulary"
opens neonatal dosing), `calculators.js` (`MEDCALC.register`, `draft`, `srcHtml`), `infusion-actions.js`
(`SMD_PRINT` for Copy/Print), `home.js` (tile + `ACT.neo`), `search.js` (per-tool items),
`sidebar-redesign.js` (Experimental toggle), `index.html`, `sw.js`, `scripts/build-www.sh`.

## The provenance rule (owner, 2026-09-30)
No dose, threshold, score item or reference value from model memory. Each clinical object carries `src` +
`quote`; the quote is a verbatim substring of the `<src>.txt` snapshot in `data/neo/sources.json.gz`, and every number in the object
appears in the quote. `node scripts/neo/validate.mjs` (and `test/neo-data.test.mjs`) fail otherwise.
Unsourced means absent and the screen says "No data on file". Units are stored as the source writes them;
the engines convert (g/kg, mcg/mg, mg/kg/min <-> g/kg/day).

## Behaviour
- **Plain language (owner 2026-10-01).** Tools grouped under Medicines / Fluids and feeding / Check and chart /
  Procedures with plain titles (`FRIENDLY` in `neo-hub.js`; the technical title stays in `techTitle` and search
  keywords), a one-line explainer per tool, a glossary, baby chips ("Born at 30 weeks 2 days"), and
  `SMD_NEO_ENGINE.condText` as sentences ("Born at 34 weeks or less, 8 to under 28 days old").
- **Every drug.** Drug doses lists every monograph drug: "Newborn dose" (band), "Newborn dose (monograph)" (the
  monograph's neonate row via `SMD_DOSECALC.engine.compute(..., neoStrict)`), "Newborn notes only", "No newborn dose".
  A band always wins; adult and child doses are never shown for a newborn.
- **Band matching** (`SMD_NEO_ENGINE.matches`): GA and PMA in completed weeks (never rounded up); PNA as
  elapsed time in days/weeks/months; `life_week` "first" = PNA < 7 d; a key the engine does not know is
  "unknown", never a match. A row that needs a value the record lacks is listed as "needs ...".
- **Dose-calc** with `smd_neo`+`dose` on: a neonate (age < 28 d) sees only neonatal rows. With a band on
  file the band block replaces the monograph rows; with no neonatal row anywhere:
  "No neonatal dose on file. Do not extrapolate." Flag off: unchanged (child rows with a warning).
- **Tenfold guard**: planned dose > 2 x band maximum = hard stop (Prepare disabled); above = warning;
  planned-dose field shows the band's unit only. High-alert drugs: Copy/Print blocked until the
  independent-second-check box is ticked (nothing stored).
- **Growth**: INTERGROWTH tables give values at z -3..+3; z between columns and PMA between whole weeks are
  linear interpolation (our method, stated on screen). Exponential velocity is shown, not calculated
  (Rush University: research use only without a licence); the two-point model is used.

## Tests
- `test/neo-patient.test.mjs` PNA/PMA/corrected age (source worked examples), month ends, leap day, guards.
- `test/neo-data.test.mjs` validator over the shipped files + that it catches tampering.
- `test/neo-monograph.test.mjs` monograph-neonatal.json is fresh, verbatim, newborn-only (no maternal text).
- `test/neo-engines.test.mjs` dose bands, guard, dose-calc strict path, prep, infusions, fluids, growth,
  procedures, TDM.
- `test/run-neo-ui.mjs` headless: flag off, every tool at 360 px, Draft badge, no dashes, tenfold stop,
  second check, dose -> prepare carry-over, search over every drug and each status, dose-calc neonate path
  (band block, monograph statements), dark mode, `[hidden]` trap.

## Gotchas
- **Cloudflare Pages caps a deploy at 20,000 files** and the repo sits just under it. The 225 snapshots were
  loose files at first and broke the Pages deploy on PR #1327; they are now one packed file. Add no loose
  per-source files under a served path.
- `neo-patient.js` must load before the others (it defines `SMD_NEO_ENGINE`); `neo-flags.js` inserts the
  files with `async=false` in `FILES` order. Node tests load `neo-patient.js` first for the same reason.
- `#neoHub` sets `display:flex`: the stylesheet carries `#neoHub[hidden]{display:none!important}` (same
  trap as `#doseCalc`, SMD-MSCQX9).
- Opening a Knowledge Library guide closes the hub (the protocol overlay sits lower).
- Bump `VER` in `neo-flags.js` AND `neo-hub.js` when data or code changes (the data fetch uses the hub's).
- Licences are NOT cleared: see [[Decisions]] 2026-09-30 and the PR description. INTERGROWTH-21st, WHO
  2024 SBI (CC BY-NC-SA IGO), NICE (international reuse needs a licence), ASHP S4S, VON, StatPearls
  (CC BY-NC-ND), BAPM and several CC BY-NC papers are non-commercial or unclear.

- **Iso figure (2026-10-12):** see [[Iso Figures]] for the isometric equipment figure shown here, its flag `smd_iso` and tests.

## Licence fix (licneo, owner-approved 2026-12-12, ships ON)
Own-words rewrite of every copied text field in `data/neo/*.json`: facts, numbers and doses stay
exact, the source is cited by name, year and URL, and no copied chart images are embedded (curves
are drawn by our own chart code from the published numeric values). Work split by file group:
phase 2 dose/prep/infusions/fluids/TDM (done 2026-12-12, session 2), phase 3 scores/ref-values/
milestones/reflexes/procedures/age/bili (done 2026-12-12, session 3), phase 4 growth-preterm
plus the growth/bilirubin curve check (done 2026-12-12, sessions 4 and 5). `quote` stays
in the data as internal provenance for `scripts/neo/validate.mjs` (verbatim substring of the
snapshot) but must not be the text the app displays: `srcLine` in `neo-hub.js` now prints the
own-words `text` (phase 2) and otherwise says the own-words summary is being prepared, never the
quote. Phase 2 added `text` to all 382 quote-only objects in dose-bands-ai, dose-bands-other,
prep, infusions, fluids, tdm and paed-register (structured rows built from our own fields, prose
hand-written), rewrote 22 near-identical existing texts, and `neo-dose.js` now shows register
`text` instead of `p.quote` (screen and Copy/Print sheet). Phase 3 added `text` to all 565
quote-only objects in scores (134), ref-values (228), milestones (17), reflexes (80),
procedures (64), age (3) and bili (39), and rewrote 52 occurrences of 34 near-identical existing
texts; structured rows (score options, centile rows, reflex timings, procedure table rows,
bili curves and plateaux) build their sentence from our own fields, prose parts hand-written.
Eleven short texts still share most content words with their quote by necessity: short
factual phrases (reflex timings, site descriptions) and texts that embed our own
structured `label` fields (hypothermia eligibility items, bili neurotoxicity risk factors).
Phase 3 was data-only beyond the VER bump (`lic2`, hub `neo3-ui5`): milestone and reflex
notes/parts display their text where the pending sentence showed before. Phase 4 added own-words
`text` to the 13 remaining quote-only objects in growth-preterm.json (3 chart notes, 4 licence
notes, 3 unit notes, 3 velocity definitions), removed the `x.quote` fallback from `part()` in
`neo-growth.js` (it now shows `text` or the pending sentence, never the quote), cited the
postnatal chart source on the preterm chart screen (`pnOut`, as `birthOut` already cited the
birth chart), and changed the MaiK scores source line in `neo-scores.js` from "each item quoted
from its source" to "each item summarised in our own words from its source". VER bump `lic3`.
Curve check: no chart images are embedded anywhere in the neonatal layer. Growth z values are
computed by our own engine (`zVals`/`postnatal` in `neo-growth.js`) from the published numeric
z tables in growth-preterm.json, and every sex/measure table block carries its `table_src`
citation; bilirubin thresholds are drawn as our own SVG in `neo-bili.js` from the numeric
AAP/NICE curve data in bili.json, with `srcLine` citations on screen. Guard:
`scripts/neo/licneo-numbers.mjs --check` against `test/neo-licence-baseline.json` (hash of every
numeric leaf per file) plus `test/neo-licence.test.mjs` (baseline, citations, high-alert flags).
Review status stays `ai_drafted` in every file, per owner decision. Withdrawn content still renders
a working screen that says what is pending; nothing is removed.

- **High-alert (audit 02):** gentamicin, vancomycin and amikacin (`dose-bands-ai.json`) and
  phenobarbital (`dose-bands-other.json`) are now `highAlert: true`, so the independent second
  check fires in dose, prepare and pump paths. `prep.json` has no flag of its own; it reads the
  dose entry, so marking the dose entries covers it.
- **INTERGROWTH-21st commercial use (checked 2026-12-12):** the INTERGROWTH-21st pages link to
  The Global Health Network terms, https://tghn.org/terms/ (redirects to https://hub.tghn.org/terms/).
  The terms say: "You must not use any part of the content on the site for commercial purposes
  without obtaining a licence to do so from the University or its licensors." They also say the
  site is provided for education and other non-commercial purposes. So commercial use needs a
  University of Oxford licence. The growth curve stays (drawn from the published numeric values
  by our own code); **owner to-do: obtain an INTERGROWTH-21st commercial licence from the
  University of Oxford, or replace the tables.**
- **Owner to-do, permission still needed (content kept, own-words rewrite only):** N-PASS criteria
  and tables (all rights reserved, Loyola University Health System), AAP 2014 hypothermia and
  AAP 2022 bilirubin supplement (copyright AAP, not openly licensed), ASHP S4S paediatric infusion
  standards and the 2020 vancomycin guideline (copyright ASHP), VON neonatal drug concentrations
  (no licence found), ISMP high-alert list (internal-use reproduction only), NICE guidelines
  (international reuse needs a NICE licence). StatPearls (CC BY-NC-ND) and WHO 2024 SBI
  (CC BY-NC-SA IGO) text is rewritten in our own words with citation; the numbers stay.

## Fixed 2026-10-17: empty GIR boxes read as 0
`null >= 0` is true in JS, so `gir()`/`pctFor()`/`additive()` in `neo-fluids.js` took an empty box as 0 and printed
"0 mg/kg/min" and "null mL/h x null%". They now return null until the boxes are filled (test in `neo-engines.test.mjs`).

