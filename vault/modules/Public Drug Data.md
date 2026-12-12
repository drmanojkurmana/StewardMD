---
tags: [module, clinical, data]
status: built-pending-remote-seed
flag: default-on (owner-approved licence fix, 2026-12-12)
---
# Public Drug Data (NPPA & CDSCO)

Official Indian public-data layer added **alongside** the existing `drugs` table in D1 (`stewardmd-prod`) without modifying or removing existing rows:

1. **NPPA DPCO 2013 Schedule I ceiling prices** (`drug_nppa_ceiling`): generic name, strength, dosage form, pack unit, GST-excluded ceiling price (INR), notification date, and Gazette S.O. number.
2. **CDSCO approved new drugs & FDCs** (`drug_cdsco_approval`): approval status (`approved`), approval year, approval date, composition, and source document URL.

## Flag & Rollout Posture
- **Ships ON** (no default-off flag per owner-approved licence fix, 2026-12-12).
- Worker `GET /composition` degrades gracefully when `0001_public_drug_data.sql` has not yet been applied (`tableMissing` guard returns the existing response without `ceilingPrice` / `cdsco`).
- Client (`api.js`) shows the `"NPPA ceiling price"` line labelled with the notification date only when `ceilingPrice` is present in the `/composition` response.

## Key Files
- **Schema migration:** `worker/migrations/0001_public_drug_data.sql` (`drug_nppa_ceiling`, `drug_cdsco_approval`, `norm_key` indexes).
- **Normalizer & exact matcher:** `worker/src/public-drug-match.js` (`normalizeGeneric`, `normalizeStrength`, `normalizeDosageForm`, `buildNormParts`, `matchNppaCeiling`, `matchCdscoApproval`).
- **Worker API:** `worker/src/index.js` (`lookupPublicDrugMeta`, `GET /composition?name=...&form=...`, `CACHE_VERSION = "11"`): attaches `ceilingPrice: { price, unit, soNo, date, source }` and `cdsco: { approved, year, source }` on exact normalized match.
- **Fetch + parse + seed scripts (`tools/public-drug-data/`):**
  - `fetch_nppa.mjs` + `parse_nppa.mjs` — live IPDMS Compendium (`nppaipdms.gov.in`, linked from `nppa.gov.in`) + NPPA PDF text extract parser.
  - `fetch_cdsco.mjs` + `parse_cdsco.mjs` — CDSCO New Drugs & FDC PDF index + `pypdf` layout extraction.
  - `load_d1.mjs` — deduplicates, builds idempotent SQL batches (`out/seed_public_drug_data.sql`), supports `--apply-local` and `--apply-remote`.
  - `fixtures/*` — saved real NPPA HTML/PDF and CDSCO PDF text extracts for deterministic parser tests.
- **Client UI:** `api.js` (`nppaCeilingHTML`, `renderDetail`, `.db-nppa` CSS), `index.html` (`api.js?v=...-nppa1`), `sw.js` (`CACHE` `-nppa1`).

## Exact Matching Rules
- Matching requires an exact match on **all three** normalized parts: `norm_generic`, `norm_strength`, and `norm_form` (including release-form distinction such as `tablet` vs `tablet sr` / `tablet er` / `tablet dr`).
- Near-misses (e.g., `650mg` vs `500mg`, `Tablet SR` vs `Tablet`, missing strength, or ambiguous multiple dosage forms under one `drugs.composition` string without `?form=`) are strictly refused (`null`) — never guessed.
- See [[MaiK Proof]] Phase 4: MaiK Proof Phase 4 can use NPPA `ceilingPrice` (not scraped brand MRPs).

## How to Test
- Parser unit tests:
  `node --test --experimental-test-module-mocks --experimental-sqlite test/public-drug-parsers.test.mjs`
- Exact matcher tests:
  `node --test --experimental-test-module-mocks --experimental-sqlite test/public-drug-match.test.mjs`
- Worker `/composition` + D1 tests:
  `node --test --experimental-test-module-mocks --experimental-sqlite test/public-drug-worker.test.mjs`
- Client unit tests:
  `node --test --experimental-test-module-mocks --experimental-sqlite test/public-drug-client.test.mjs`
- Headless Chrome UI test:
  `node test/run-licdrug-ui.mjs`
- Worker dry-run check:
  `cd worker && npm run check`

## Open Owner / Deploy Steps
1. Apply migration `0001_public_drug_data.sql` and seed `drug_nppa_ceiling` + `drug_cdsco_approval` to remote production D1:
   `node tools/public-drug-data/load_d1.mjs --apply-remote`
2. Deploy `stewardmd-api` Worker (`deploy-worker.yml` or `cd worker && npm run deploy`).
3. Re-run `fetch_nppa.mjs` / `fetch_cdsco.mjs` + `load_d1.mjs --apply-remote` periodically when NPPA issues new DPCO notifications or CDSCO publishes new approval lists.
