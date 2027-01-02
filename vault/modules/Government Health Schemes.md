---
tags: [module, data, clinical]
status: LIVE for all users (client flag default ON since 2026-09-04, owner approved). D1 `stewardmd-govschemes` (binding GOVSCHEMES_DB) provisioned 2026-09-02; Dr. NTR Vaidya Seva Trust (AP, 3713 packages) is the first dataset. Server routes (functions/api/schemes) need only the D1 binding, no env flag
flag: smd_govt_schemes - module master, default ON since 2026-09-04 (?gs=0 hides per device)
---
# Government Health Schemes

National database of India's government health-assurance schemes (28 states + 8 UTs + Central,
including PM-JAY) — every scheme's native package/code system, clinical mappings, rates,
eligibility, investigations, documentation, and source provenance, searchable by disease,
procedure, or government code. Three-phase build (see the owner's original spec, kept verbatim
in this session's transcript): Phase 1 foundation + data engine (this note's current scope),
Phase 2 national data + clinical crosswalk, Phase 3 production UI + maintenance.

**Read [[Decisions]] (2026-09-02 entry) before touching this module** — every schema/versioning
choice below traces back to that entry and the precedent it cites (Medical Updates, Drugs DB,
ONCQIS review).

## Key files
- `functions/db/govschemes_schema.sql` — the D1 schema (database `stewardmd-govschemes`, binding
  `GOVSCHEMES_DB`, not yet created remotely). `jurisdictions` / `sources` / `schemes` /
  `scheme_versions` / `packages` (+ `packages_fts` FTS5, triggers) / `crawl_logs` /
  `clinical_concepts` / `clinical_synonyms` / `concept_package_map` (Phase 2 shape, empty now).
- `functions/db/govschemes_seed_jurisdictions.sql` — 28 states + 8 UTs + Central, seeded once.
- `scripts/govschemes/ingest_ntr_vaidya_seva.py` — the first real ingestion adapter: parses the
  Dr. NTR Vaidya Seva Trust XLSX (raw zipfile+XML, NOT openpyxl - see gotcha below) into
  normalized `INSERT` SQL matching the schema above.
- `functions/_schemes_repo.js` + `functions/api/schemes/[[path]].js` — the read API (2026-09-03,
  extended 2026-09-04 for Browse). GET-only, fail-safe (DB/binding error -> 200 + `{error:"unavailable"}`,
  never 5xx): `/jurisdictions`, `/schemes?state=`, `/specialities?state=&scheme=`,
  `/browse?state=&scheme=&speciality=&limit=&offset=` (paginated, no free text), `/search?q=&state=&limit=`,
  `/compare?q=`, `/package/<id>`. `rate_tier` is always carried alongside `package_amount`
  (safety-critical - amounts are only comparable with the tier visible).
- `govschemes.js` + `govschemes.css` + `govschemes-flags.js` — the UI: `window.SMD_GOVSCHEMES`
  full-screen overlay, same pattern as the Drugs Database overlay in `api.js`. **2026-09-04
  redesign** (owner rated the search-only v1 "1/10 UX"): a Browse/Search segmented tab replaces
  the old single screen. Browse is tap-only, no typing — states (package counts) -> schemes/branches
  (auto-skipped when a state has exactly one, true for 26/29) -> speciality categories (chip grid,
  auto-skipped when a scheme carries no speciality tags at all - true for 8 PDF-parsed states:
  UP/Rajasthan/Punjab/Odisha/Nagaland/Himachal/Haryana/Central) -> paginated package list with a
  tappable breadcrumb once drilled in. Search keeps the original free-text/code search + state
  filter + cross-state compare, unchanged in behaviour. Every detail panel shows the source's
  `verification_status` and flags anything not literally `"verified"` with a visible amber warning.
- `test/govschemes-api.test.mjs` (unit, no D1) + `test/run-govschemes-ui.mjs` (real headless-Chrome
  CDP test against `wrangler pages dev` + local D1) — both green as of 2026-09-03.

## Design decisions worth knowing
- **Native codes are never altered.** `packages.treatment_code`/`speciality_code` store exactly
  what the government document says. A correction is a new `scheme_version`, never an in-place
  edit — see the schema file's own header comment.
- **Versioning is per scheme_version (one published document), not per package row.** These
  documents are issued as whole replacements, not incremental diffs.
- **Natural key is `(scheme_version_id, speciality_code, treatment_code)`, not treatment_code
  alone.** Confirmed against the real NTR dataset: 332 treatment codes are legitimately reused
  across different specialities with different amounts (e.g. `S11.36.3` under Cardiothoracic,
  ENT, and General Surgery). Don't "dedupe" these on import.
- **Admin review is currently the lighter Medical-Updates-style flow** (AI-assisted draft →
  human eyeballs it → single admin publish), not the two-gate ONCQIS accept/reject/edit/verify
  state machine. That's a deliberate Phase 1 trade-off, not the intended Phase 3 production
  review gate — see the Decisions entry's trade-off paragraph before shipping this to real users.

## Gotcha
The NTR Vaidya Seva workbook (`~/Downloads/Dr. Nandamuri Taraka Rama Rao Vaidya Seva Trust.xlsx`)
makes `openpyxl.load_workbook()` throw `TypeError: Fill() takes no arguments` — a malformed
stylesheet in the file, not a code bug. Worked around by parsing `xl/worksheets/sheet1.xml` +
`xl/sharedStrings.xml` directly via `zipfile`/`xml.etree`, handling BOTH shared-string (`t="s"`)
and inline-string (`t="inlineStr"`) cell types (this file uses inline strings exclusively -
`sharedStrings.xml` has zero entries). Other states' workbooks may use either form or may open
fine in openpyxl - don't assume the raw-XML path is universally required, but keep it as the
fallback since government-authored XLSX files are not reliably well-formed.

## National scheme registry status
28/28 states, 8/8 UTs, Central: registry (name/type/code) seeded and live in D1.

**Ingested (live data, verified by remote query 2026-09-04):** 23/37 jurisdictions, 53,436
packages — Tamil Nadu 4,298 · West Bengal 4,388 (5 scheme_versions: Grade A 1,921 · Grade B 1,563
· Grade C 404 · Grade R 218 · Critical Illness Package 282) · Nagaland 4,008 (2 scheme_versions:
CMHIS-EP semi-private 2,004 · CMHIS General/PM-JAY 2,004) · Andhra Pradesh 3,713 · Karnataka 3,155
· Bihar 2,675 · Rajasthan 2,439 · Himachal Pradesh 1,896 · Arunachal Pradesh 1,685 · Gujarat 2,315
· Kerala 2,286 · Uttarakhand 1,585 · Odisha 1,569 · Punjab 1,322 · Assam 1,577 · Telangana 1,867 ·
Mizoram 3,686 (Annexure A Public 2,003 + Annexure B Private 1,683) · Uttar Pradesh 1,799 ·
Delhi 1,991 · Chhattisgarh 1,735 · Central PM-JAY HBP 2022 1,651 · Haryana 1,587 ·
Meghalaya 209 (OPD 130 complete + IPD 79, partial - see below). Each row carries its source's `rate_tier` verbatim where the source publishes one
(Tier 2, Tier1(X), Non-NABH, A1, ...) - amounts are only comparable with the tier visible.
Telangana's source publishes a single price per procedure (no tier split) - `rate_tier` is
intentionally blank there, not guessed. All `scheme_versions.status = 'draft'` (Phase 1's admin
review pass hasn't run - see the module's own trade-off note above before flipping
`smd_govt_schemes` on).

**QA pass across all 15 jurisdictions, 2026-09-04 (remote query, read-only, no data changed):**
zero-rate percentage is fine everywhere (0-23%, all attributable to genuinely-priced-differently
rows like haemophilia factor concentrates or "Included in package") EXCEPT one real defect worth
the owner's attention before the admin review pass: **`treatment_name` is blank on 86% of
Haryana's 1,290 rows (1,110), 22% of Central PM-JAY's 1,646 (256), and 19% of UP's 2,000 (379)**
- all three came from `ingest_layout_pdf.py`. Root cause confirmed by direct query: on the
affected Haryana rows, `package_name` holds a fragment of wrapped criteria text ("dressings etc.
as deemed necessary;") instead of either the real package name or the procedure name - the
two-pass parser's leading/trailing text-buffer logic is picking up the wrong wrapped-cell text
for these specific rows. Not re-parsed tonight (a live fix risks the exact kind of guessing this
project won't do unsupervised) - flagging precisely so it's fixed with the source PDF in hand,
not guessed from the DB.

**Telangana (2026-09-04)** — the portal has no reachable package master (confirmed in
`govschemes_verified_sources_batch1.md`: the rate-revision GO PDFs 404 even from inside the
portal). The owner supplied the full "Surgery/Therapy List (Consolidated)" as an `.rtf` export
instead of the image-only 142pp PDF this session had been trying (and failing) to OCR. Converted
via `textutil -convert txt`, parsed by `scripts/govschemes/parse_telangana_rtf.py` (one field per
physical line; record shape - 6 vs 7 fields - detected structurally, not guessed; a data row's
terminator MUST be exactly "Yes"/"No" or it's rejected, never absorbed). 1869/1876 rows parsed
clean (7 rejected: 3 have a genuinely blank package amount in the source, 4 Rheumatology ICU rows
carry an extra "Routine Ward-.../ICU..." stay-cost column this parser doesn't handle - left out
rather than guessed at). 2 duplicate treatment codes in the source (S8.3.1, M19.1, each under a
different name/amount) - first occurrence kept, both logged in `crawl_logs.detail`, never merged.
Spot-checked 5 known-correct rows (S1.19A, S1.2.1, S1.21.1A, S5.16.1A, M15.1.1) against the source
before loading - exact match on code/name/amount/ICD/reserved. `sources.verification_status =
'unverified'` (no live URL to re-verify against) and `sources.document_type = 'rtf'` - this is
recorded honestly as owner-supplied, not portal-verified.

**Assam solved 2026-09-04 via a different, cleaner source than the MMLSAY PDF this project already
rejected.** The MMLSAY PDF still fails the same way (overlapping text boxes shift prices between
columns) - but Assam ALSO runs AA-MMJAY (Atal Amrit Abhiyan), whose "PMJAY Package Master" page
(`atalamritabhiyan.assam.gov.in/information-services/pmjay-package-master`) is a plain
server-rendered Drupal HTML `<table>`, not a React SPA and not a PDF - confirmed by `curl` (exact
bytes, table present with no JS execution needed). `scripts/govschemes/ingest_assam_html.py`
(stdlib `html.parser` only) extracts it by exact column index from the real `<th>` header row -
no "Nth numeric token among free text" heuristic like the PDF adapters need, because Package
Price sits in its own `<td>`. 1,578 rows found, 1 dropped (`US001A`'s Package Price cell is the
literal text "Upto 1 lakh", not a number — caught by requiring a clean `^[0-9,]+(\.[0-9]+)?$`
match, not silently mis-parsed as ₹1 from the stray "1" in "1 lakh" — an early version of this
script did exactly that before the check was added). Spot-checked BM001A (₹7,000) and the doc's
own recorded first-row sample against the loaded data - exact match.

**Punjab solved 2026-09-04 with a NEW header-position-aware parser
(`scripts/govschemes/ingest_pdf_columnar.py`) — 1,229 packages loaded.** The "Nth numeric token"
heuristic in `ingest_layout_pdf.py` was correctly identified as unfixable-by-tuning (Punjab's
Stratification/Implant free text sometimes contains numbers, inconsistently row to row - see the
git history for the full original writeup). The real fix, built and validated this session: read
real per-word bounding boxes via `pdfplumber` (not `pdftotext`'s space-approximated columns), and
assign every data-row word to a column by comparing its X-POSITION against boundaries derived
from the PDF's OWN header row - the same way a human reading the table would, and the only
technique immune to a stray number matching by coincidence. Confirmed on real ambiguous rows:
IN004A's two "look-alike" numbers (Procedure Price and Total Package Price can print the exact
SAME value, e.g. both "7,000", when a row has no addon) are correctly told apart by which side of
the page they're on - verified against the source doc's own recorded samples (IN004A=150,000,
IN004B=75,000, MC005A=90,700, MC007A=98,900, all exact). 1,229/1,668 codes priced (73.7%, in line
with Central's 87%/UP's 85%); every one of the 439 unpriced rows checked traces to a genuine
non-flat-rate cell (ward-stay bands like "HDU-3300", age-stratified bands like "Adult-14000") or
a rare boundary edge case - never a wrong number silently emitted. `treatment_name` is
best-effort for multi-line-wrapped entries (documented limitation: this PDF's own layout
genuinely splits one procedure's wrapped text both above AND below its code line, an ambiguity
inherent to the source, not this parser) - `package_amount` is unaffected, since it's read only
from the code's own physical line, never a continuation line. See the script's own docstring for
the full technique (column-boundary derivation, the letter-spacing artifact this PDF applies to
some wrapped text and how `smart_join` reconstructs real words from it, and what remains a
documented heuristic vs. what's now geometrically exact).

**Himachal and Odisha solved the same day, both with `ingest_pdf_columnar.py` - 1,896 and 1,569
packages.** Himachal's header first LOOKED structurally different (a search for "Total" hit many
different y-positions) - turned out to be a false alarm: those were all "% **Total** Body Surface
Area Burns" inside ordinary procedure-name text, not a repeating header. Its real header renders
cleanly on ONE line (not stacked/letter-spaced like Punjab's), but far more densely packed
(genuine inter-column gaps as small as 6pt) - the original `build_columns` (merge any words
gapped <15pt) catastrophically over-merged it, turning "Tier3 (Z)" through "Level of Care" into
one 250pt-wide blob that silently swallowed six unrelated columns into what should have been the
rate (near-total failure: 1/2506 rows priced on the first attempt). **Root cause and fix
generalize past just Himachal**: replaced whole-header merging with `phrase_bounds()`, which
finds ONE target phrase (rate, code, or name-boundary) and derives its column edges from just its
own immediate single-word neighbours - no distance threshold to get wrong. Also found and fixed
on Odisha: the "nearest header word" itself can be far from the actual data column it labels
(header says "Reservation Public Hospitals (Y/N)" starting ~100pt right of the price, but the
real Y/N value renders only ~20pt right) - added `MAX_MARGIN` (12pt) capping how far a boundary
can drift from the phrase's own edge, which incidentally also improved Punjab's own yield
(1,229 → 1,322 rows) by tightening an over-wide boundary there too. Both re-validated against
documented source samples before loading: Himachal BM001A/B/C = ₹7,000/50,000/62,500 (exact);
Odisha SV019K = ₹78,100 (exact match to `govschemes_verified_sources_batch3.md`'s own recorded
sample). Odisha's remaining ~591 unpriced rows include some likely-real prices with a stray
adjacent character (e.g. `')187500'`, `'t102400'`) rather than a clean number - left dropped
rather than guessed at by stripping the contamination; a real next increment if this data is
wanted.

**Still not loaded:** Assam's OWN MMLSAY PDF (superseded by the AA-MMJAY HTML table already
loaded - MMLSAY not retried), Ladakh (its PDF is a code crosswalk with no prices).

A PaddleOCR-based fallback
(`scripts/govschemes/paddle_tables.py`, plain OCR + geometric row-reconstruction, since
PP-StructureV3's full pipeline OOMs on this machine) was trialed on 1 Telangana page before the
RTF made that moot - it read codes/names/amounts correctly but doesn't merge wrapped-cell
continuation lines into their parent row, so it's not yet trustworthy for a full run on
Punjab/Himachal/Assam without a human spot-check pass. Left for the owner: OCR output is a digit
transcription risk this project has been explicit about never guessing past.
**Uttarakhand solved 2026-09-04 via the live JSON API** (`POST sha.uk.gov.in/CMS/GetSpecDetails`,
body `SPEC_CODE=<code>`, one call per each of the 24 speciality codes the portal itself lists) -
the safest source shape ingested so far: PROC_AMT is a plain numeric JSON string, no free-text or
layout-position guessing at all. 1,622 rows fetched (exact match to the count recorded in
`govschemes_verified_sources_batch2.md`, confirming the API is stable), 37 genuine duplicates in
the source itself (same code/package/amount, differing only by typographic encoding - curly vs
straight apostrophe, bullet vs "o") deduped to first-seen, 1,585 loaded.
`scripts/govschemes/ingest_uttarakhand_json.py` reads the fetched JSON files (fetch step kept
separate/inspectable, documented in the script's own docstring - not baked into the ingester).
11.1% zero-rate, checked and genuine (General Medicine conditions like malaria/dengue/sepsis
priced by ward-stay in the source, not a flat package - same pattern already seen in other states'
"M2.x General Medicine" sections).

**West Bengal solved 2026-09-04**, also via a live server-rendered HTML endpoint - Swasthya
Sathi's package search (`POST tms.swasthyasathi.gov.in/portal/SSPPackage.asp?dw=<grade>`, classic
ASP, needs BOTH the querystring `dw` AND a form-encoded body `cbo_pckg=<grade>&cbo_Procedure=` or
it either 411s or re-renders the empty search form). `scripts/govschemes/ingest_westbengal_html.py`
- same `html.parser` approach as Assam. Ten hospital-grade/category values exist
(`govschemes_verified_sources_batch3.md`); 4 fetched and loaded tonight as 4 SEPARATE
scheme_versions (Grade A/B/C/R + Critical Illness Package - never merged into one natural-key
space, since the same procedure can recur across grades at a different price): 4,388 rows total.
The remaining 5 (Implants ORTHOPAEDICS/CARDIO/ONCOSURGERY, Investigation Package NABH/Non-NABH,
`dw=5/6/11/8/9`) do NOT work the same way - the server correctly registers the selected category
(confirmed: the returned page's `<option value="5" selected>` shows it) but renders the empty
search form instead of a results table, unlike Grade A/B/C/R/Critical-Illness which all returned
results from the identical request shape. Needs real investigation (probably a required
`cbo_Procedure` value for these categories, or a session/cookie step) before it's worth
attempting again - not guessed at or forced tonight.
One real near-miss caught before loading: the page is served as cp1252 (single-byte, confirmed by
byte-histogram - no UTF-8 multi-byte sequences present), and decoding it as UTF-8 with
`errors="replace"` turned every en-dash into a "�" replacement glyph in clinical procedure names; fixed by
decoding as cp1252 properly instead of papering over it.

**Odisha's signed-URL problem WAS solved 2026-09-04** (Chrome DevTools MCP: navigated to the GO
index, clicked "Download PDF", read the freshly-minted `secure-file/view?f=...&e=...&s=...` URL
off the resulting network request, fetched it with plain `curl` before its ~10-minute expiry -
120pp, matches the doc's recorded size/page-count exactly) - **but the data itself isn't safe to
load**, for the SAME reason Punjab and Himachal were rejected, now confirmed a third time: LOS
sometimes renders as a bare number (not consistently "NA" or "X days" text), so 2,121/2,604 code
rows (81.5%) have more than one numeric token after the procedure code and the existing "Nth
numeric token" rate-column heuristic can't tell "255500" (the real Package cost) from "5" (LOS)
apart reliably. This is now the THIRD state confirming the same systemic weakness in
`ingest_layout_pdf.py`'s rate-column selection - solved the same day, see above (built on Punjab,
then re-run on Odisha itself: 1,569 packages loaded).

**Arunachal Pradesh loaded 2026-09-04, codes+names only, owner explicitly accepted no amounts** -
the source genuinely publishes no rupee column (confirmed: `packageratelist.aspx`'s own page
title says "Package Rate List" but the GridView has none, per `govschemes_verified_sources_
batch3.md`). ASP.NET WebForms postback (33 speciality-dropdown categories × paginated GridView,
each needing fresh `__VIEWSTATE`/`__EVENTVALIDATION` per page - `scripts/govschemes/
ingest_arunachal_json.py` reads pre-fetched JSON, fetch logic kept separate). 1,685 procedures
after dedup (2,165 raw rows fetched, including a retry of one category that failed with a
connection reset on the first pass). `package_amount=0` on every row, `rate_tier='Amount not
published by source'` - the public UI's amount formatter already renders nothing for amount≤0,
so this doesn't display as a false "₹0/free", and the explicit tier label states why.

**No usable source located yet (need a PDF from the owner):** Madhya Pradesh, Chandigarh, J&K,
Jharkhand, Puducherry, Goa, Tripura, Maharashtra, Manipur, Sikkim, A&N Islands, Lakshadweep,
DNH&DD.

**`scripts/govschemes/ingest_layout_pdf.py`** (2026-09-03) — adapter for HBP-family PDFs that
docling can't parse (column headers print only on page 1, not on continuation pages). Runs
`pdftotext -layout`, which keeps column x-position on every page without needing headers, then
reconstructs rows with a two-pass line-position parser (not a simple line-regex - a table cell
taller than one row, e.g. the wrapped "Procedure Name" criteria text or the speciality name,
prints at its OWN vertical center on separate output lines, interleaved with the row it doesn't
belong to). `treatment_code`/`package_amount`/`rate_tier` are exact (parsed from the same
physical line, or rejected outright - a garbled/unpriced row is dropped, never guessed at 0).
`package_name` is kept only when it's IDENTICAL across every procedure sharing a package prefix
(majority vote) - Haryana's column order puts Procedure Name BEFORE the code, so a naive
"last token before the code" grab pulls criteria text instead; the vote catches and blanks that.
`speciality_name` isn't attempted at all (unreliable whether it's inline or wrapped, per state) -
left blank on purpose. Central/UP: ~87%/85% of code rows carry a fixed rupee amount (the rest
are genuinely priced "Included in package" / by ventilator-day / per-unit in the source PDF, not
a parser miss - spot-checked). Haryana: ~69% (same causes, plus more "No change" rows). Read the
script's own docstring before reusing it on another HBP-style PDF.

**`treatment_name` page-header leakage - found 2026-09-04, not yet fixed, likely also affects the
already-loaded Haryana/Central/UP `treatment_name` gaps flagged in the QA section above.** Tried
this script on Mizoram's Annexure B (Private EHCP, 154pp PDF, structurally the safest-looking
candidate of the night - single unambiguous rate column per procedure, verified by a full
numeric-token scan: 0 rows with more than one numeric token after the code). It parsed fine at
first glance (BM001A -> ₹8,800, exact match to the source doc's sample) but 129/1683 rows (7.7%)
carry a REPEATING PAGE HEADER phrase ("Reservation Private Hospitals (Y/N)", "Rates (₹)", "Sl.No")
leaked into `treatment_name`, prefixed or appended - HEADER_NOISE doesn't include this state's
exact header wording, so the leading/trailing-continuation state machine absorbs it as if it were
wrapped procedure-name text on a fresh page. Not loaded - would need HEADER_NOISE (or a smarter
"does this line look like the recurring header block" check) extended per-state, and every
already-loaded ingest_layout_pdf.py jurisdiction re-checked for the same failure mode before
trusting `treatment_name` there. Left as a real next step, not patched under time pressure
tonight (touching the shared script risks a subtle regression on already-loaded data with no
time left to re-validate all of it before the owner wakes).

**Fixed, later the same day: Mizoram Annexure B loaded (1,683 packages).** `ingest_pdf_columnar.py`
solved it exactly as predicted - `header_bottom` stops continuation search from crossing into
header text, so the "Reservation Private Hospitals (Y/N)" leakage that hit 129/1,683 rows on the
old script hits 0/1,683 here (checked directly: zero occurrences of that phrase in the loaded
data). BM001A = ₹8,800, exact match to the source doc's sample. Its header renders cleanly (no
letter-spacing artifact, unlike Punjab/Odisha) so this was a straightforward run once the
`--code-header`/`--rate-header` phrases were identified ("Procedure code HBP 2022" / "Rates
(₹)").

**Fixed 2026-09-04: Central/Haryana/UP `treatment_name` gaps re-run with `ingest_pdf_columnar.py`,
all three replaced (old scheme_version deleted, verified 0 rows remaining, before the reload -
same care as every other replace tonight).** `blank_name` 22%/86%/19% -> **0%/0%/0%** on all three,
confirmed by direct query. Central 1,646 -> 1,651 packages, Haryana 1,290 -> 1,587, UP 2,000 ->
1,799 (fewer rows than before on UP specifically - the old script's looser matching had shipped
more rows at the cost of the blank names being fixed; this is deliberately fewer-but-verified,
same trade-off already made across every other jurisdiction tonight). Two more layout variants
found and handled:
  - Central & Haryana: `Tier1(X)` renders as ONE token (no space) - Himachal/UP render it
    `Tier1 (X)`/`Tier3 (Z)` as two. `phrase_bounds`'s phrase-splitting already handles both since
    the target phrase is given verbatim per state, not assumed.
  - **Haryana's column order is reversed** - "Package Name | Procedure Name | Procedure code |
    Tier3(Z)..." puts Procedure Name BEFORE its code, not after (the same fact the original
    `ingest_layout_pdf.py` docstring already flagged as a `package_name` gotcha - now confirmed
    structurally). Added `--name-left-header` to `ingest_pdf_columnar.py`: when given,
    `name_region` is derived as (that phrase's right edge, code column's left edge) instead of
    the default (code's right edge, name-right-header's left edge) - same "raw gap between two
    cleanly-rendering neighbours" principle, just facing the other direction.
  - Spot-checked BM001A/BM002A/BM001E across all three against each other AND the raw PDF text
    (Central and Haryana's BM001E both = ₹120,000 independently - cross-validates both).

**Meghalaya loaded 2026-09-04, owner exported the files directly from their own browser session**
(the client-side wpDataTables export needs a nonce/session this project's own automated fetch
couldn't obtain - see the still-open finding below). 209 packages: OPD table 130/130 rows -
**complete**, matches the 130-entry count already recorded in `govschemes_verified_sources_
batch3.md`; IPD table 100 rows fetched but **PARTIAL** - `Sl.No` starts at 372, not 1, meaning
the owner's export captured one page of a server-side-paginated table, not the whole IPD master.
Loaded as-is (partial real data beats none) but `scheme_versions.version_label` and every ingest
comment say so plainly - this is not represented as the complete IPD table anywhere. Real next
step if wanted: get the remaining IPD pages (paginate to "All" or export each page) from the
owner's own browser session, same as this batch.

**Source inventory (research, not yet ingested):** `functions/db/govschemes_source_inventory.md`,
compiled by agy 2026-09-02 — **29/35 FOUND** (a package master located on an official govt
domain), **6/35 PARTIAL** (Manipur, Sikkim, Tripura, A&N Islands, DNH&DD, Lakshadweep: scheme
identified but no standalone state package master - they run 100% on the central NHA PM-JAY
HBP 2022 master), 0 NOT FOUND. Two structural findings worth knowing before Phase 2 ingestion:
- Most converged states inherit the central **PM-JAY HBP 2022** master (1,949 procedures) as
  their baseline, so ingesting that ONE central document covers a large share of India at once;
  state-specific masters are then deltas/extensions on top of it, not independent universes.
- Employee schemes (Delhi DGEHS, Rajasthan RGHS, Assam MMLSAY, Nagaland CMHIS-EP) benchmark
  against **CGHS** rate lists - a second shared baseline.

**URL liveness sweep (2026-09-02, `functions/db/govschemes_url_sweep_2026-09-02.txt`)** - all 79
unique inventory URLs curl'd (HEAD, follow redirects, 20s, browser UA). Results and what they mean:
- **55 reachable (200), 4 redirects to live sites, 20 unreachable (status 000).**
- **The 20 unreachable are NOT geo-blocking and NOT dead links** (an earlier draft of this note
  said geo-blocking - wrong, corrected the same day: the machine is IN India, Andhra Pradesh,
  `125.62.195.178`). Real diagnosis: `pmjay.gov.in` (`14.143.233.34`) is filtered at the TCP level
  on BOTH ports 80 and 443 - `nc` reports closed/filtered, curl connect time 0.000s (immediate
  failure, not slow). DNS resolves fine. Chrome on this Mac (real network, not the sandbox) times
  out on it and on `cghs.gov.in` too. ~20 NIC-hosted portals (`14.143.x`, `164.100.x` address space)
  failing identically points at this ISP blackholing routes toward NIC, not 20 simultaneous
  outages. **Confirm by retrying from a different network (mobile hotspot).** `pmjay.gov.in` and
  `cghs.gov.in` are known-live sites.
- **One genuine anomaly:** `mjpjay.gov.in` has NO DNS record at all - unlike the timeouts, that is a
  wrong/defunct hostname. `www.jeevandayee.gov.in` is the real Maharashtra MJPJAY portal.
- **HTTP 200 proves nothing on these portals.** All 55 "successes" are `text/html`, and loading one
  in a real browser (`cmchistn.com/package_master`) showed a React app rendering a soft "404 Page
  Not Found" behind the 200. So agy's deep-links are unreliable in BOTH directions: a timeout is
  not dead, and a 200 is not found. An earlier draft here listed "5 real package-master HTML
  pages" off those 200s - also wrong, withdrawn. **Only a URL loaded in a real browser and SEEN to
  contain codes + amounts counts as found.** That verification is the `govschemes_verified_sources_
  batch{1,2,3}.md` files (Claude subagents driving Chrome via DevTools MCP, 2026-09-02).
- **Central PM-JAY workaround:** `nha.gov.in/PM-JAY` (the same authority, National Health
  Authority) IS reachable (200) while `pmjay.gov.in` is not - the HBP 2022 master should be
  sourced from there.

Deps: [[Decisions]]

## Data defects seen 2026-10-04
- PM-JAY HBP-derived sheets (Nagaland, Himachal, UP, Bihar, Kerala, ...) store `package_amount` 0: no rate
  in the source. MaiK shows "price not listed" (`maik-engine.js schemePrice`), never "Rs 0".
- **Telangana (Rajiv Aarogyasri) import: most rows hold `package_amount` 23003800880010350**, a parse
  defect (concatenated digits). MaiK treats any amount of Rs 1 crore or more as "price not listed".
  The import needs re-parsing; D1 not fixed yet.
- MaiK's scheme vocabulary (aarogyasri -> `andhra-pradesh/ap-ntr-vaidya-seva` + `telangana/telangana-aarogyasri`,
  pmjay -> `central`, cmchis -> `tamil-nadu`, mjpjay -> `maharashtra` with 0 packages) lives in `edge-router.js` SCHEMES.

## iPad (2026-11-04, iPad standards pass)
- On `html.smd-tablet` at 1000 px and wider, a package tapped in a Browse package list or in Search results opens in a
  pane beside the list (`openDetailSplit` in `govschemes.js`, root class `.gs-split`, layout in `ipad-clinical.css`).
  `renderList` / `renderBrowseBody` clear the split, so changing level or tab returns to the full-width list. Phones
  and narrow Split View keep the push to the detail screen.

## 2026-11 look (flag `smd_ref_ui2`, default ON, 2026-11-10)
- Shared with [[ICD Search]]: `ref-ui.js` (`window.SMD_REFUI`: flag, search field with clear button, composed
  empty/error block with Try again, loading rows, copy) and `ref-ui.css` (every rule scoped to `.r2`, which
  `open()` toggles on `#gsOverlay` on each open). Same system as the OPD queue's new screen: one emerald, green-tinted
  greys, the iPhone's own face, surfaces 24 / controls 14 / tags 8, 44px targets, tokens only below the palette block.
- **Kill switch:** `?refui=0` or `localStorage smd_ref_ui2=0` brings back the earlier screen untouched (its markup
  branches and `govschemes.css` are still there). If `ref-ui.js` is missing from the bundle the module falls back by itself.
- New here: states, schemes and categories are grouped lists, package rows lead with name then amount + tier (tier is still always shown, "tier not stated" when missing), "Showing 40 of 85 packages" line, Try again on a failed load, long detail values sit under their label. Fixed for both looks: the breadcrumb showed an empty last crumb at the scheme level (now "Scheme"). No API or data change.
- Tests: `test/ref-ui.test.mjs` (flag, helpers), `test/run-ref-ui.mjs` + `test/ref-ui-harness.html` (headless
  Chrome, every state of both screens, flag off, 320/390, light/dark; CI `.github/workflows/ref-ui.yml`).
  Reference screenshots: `docs/ref-ui/screens/`. **Not yet seen on a phone.**

## 2027-01-01 — AP re-export, Telangana absurd prices, empty-field display
- Owner: Scheme Search on his phone did not have AP code M5.14, and Telangana
  General Medicine rows all showed ₹23,00,38,00,88,00,10,350. Fresh export from
  the official portal (drntrvaidyaseva.ap.gov.in/asri_proceduresearch) is 3,713
  rows and was verified **identical row-for-row to the existing repo seed**,
  M5.14 included (CARDIOLOGY, Medical management of Atrial Fibrillation, IP,
  ₹15,000) — so live D1 does not match the repo seed. Fix in PR (not merged at
  time of writing): `functions/db/govschemes_replace_ap_2027-01-01.sql` deletes
  every AP scheme_version, then the regenerated seed (version_label
  `2027-01-01 portal export`, source URL recorded, `verified`) re-inserts all
  3,713; `.github/workflows/govschemes-d1-update.yml` runs both against remote
  D1 on merge to main (production environment, same Cloudflare token as the
  Worker deploy — its D1 scope is unconfirmed) and verifies AP count / M5.14 /
  zero absurd amounts. Ingester now has deterministic IDs and rejects
  ≥₹1-crore amounts and duplicate natural keys. Exact code search is now
  case-insensitive (`upper(treatment_code) = upper(?)`).
- Telangana absurd amounts (the 2026-10-04 concatenated-digits defect, now seen
  live on the owner's phone): the replace SQL zeroes every
  `package_amount`/`rider_amount` ≥ ₹1 crore in all jurisdictions, so the UI
  says "Amount not stated"; `govschemes.js` `inr()` also refuses ≥₹1 crore
  (same rule as MaiK). Parser/ingester guards added so concatenation cannot
  recur (`parse_telangana_rtf.py` rejects multi-token/>7-digit amount fields;
  `ingest_telangana.py` drops+reports ≥₹1-crore rows). **True Telangana prices
  are still not fixed and were not guessed** — they need a clean re-parse of
  the owner-supplied source RTF, which is not in the repo.
- Empty-field display (owner, Telangana M2.16.2A detail): ICD code `-`, rate
  tier "not stated" and pre-authorisation "Not required" were circled. Those
  are absent in the Telangana source (native `-` placeholder, single price so
  no tier, `preauth_required` never set by importers) — not hidden data, and
  no ICD codes/tiers were invented. UI now hides empty/placeholder fields
  (`-`, `--`, `NA`, `N/A`, `null`), shows rate tier / pre-authorisation only
  when actually stated, drops empty Codes / Amount & stay / Reference
  sections, and falls back package_name → treatment_code → "Unnamed package"
  for blank treatment names. The replace SQL also blanks stored `-`/`NA`
  placeholders in icd/ichi/package code, treatment type and pre/post
  investigation. "Amount not stated" is kept — that one is honest.
- Phone proof pending: merged ≠ live. After merge + workflow success (+ OTA
  for the `govschemes.js` display fixes), owner checks M5.14 and a Telangana
  package on his phone.
- ICD crosswalk (owner, same day: "every scheme should have all applicable ICD
  codes and vice versa"): new `package_icd_codes` table in the govschemes D1
  (`functions/db/govschemes_icd_crosswalk.sql`, run by the same workflow),
  populated only from source-published `packages.icd_code` values (multi-code
  fields split; placeholders never migrate). Package detail returns
  `icd_codes[]` and shows them as chips; `GET /api/schemes/by-icd?code=&system=`
  (exact code + children `<code>.x`) and ICD code detail's `scheme_packages[]`
  give the reverse direction. **Audit counts (repo seeds, 2027-01-01): 28,755
  rows across 13 `data/govschemes/sql/*.sql` seeds hold zero real ICD codes
  (Kerala 2,206 all `XXX`, rest blank); AP 3,713 has no ICD column.** So most
  packages are unmapped until a clinically reviewed name → ICD-10 mapping is
  built — that mapping is the next step, not auto-guessed here, and no screen
  claims a package is mapped when it is not.
- Telangana tier amounts solved (official portal checked 2027-01-01,
  rajivaarogyasri.telangana.gov.in Current Procedures): medical rows publish
  `Routine Ward-2300 HDU-3800 ICU without Ventilator-8800 ICU with
  Ventilator-10350` as one amount field — that concatenation IS
  23003800880010350 (183 rows share the string; M2.30A/M2.11A/M2.22A/M2.16.2A
  verified). Parser now parses that pattern explicitly (package_amount =
  Routine Ward base, rate_tier = full breakdown, amount_raw preserved; other
  multi-number amounts still rejected), and the replace SQL repairs the exact
  known value in live D1 before zeroing any other absurd amount. Official
  current tables hold 1,561 priced entries (Surgical 1,059 + Medical 502) vs
  1,867 rows from the older owner RTF in D1 — full Telangana re-import from
  the official tables is pending an extraction route (no Excel export on the
  portal; browser extraction could not capture the complete table), so the
  exact-repair + guards ship first and true full replacement follows.
