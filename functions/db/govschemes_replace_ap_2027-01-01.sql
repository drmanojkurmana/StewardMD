-- StewardMD — Government Health Schemes: replace the AP (Dr. NTR Vaidya Seva)
-- dataset in live D1 and clean concatenated-price artefacts. 2027-01-01.
--
-- RUN ORDER: this file FIRST, then functions/db/govschemes_seed_ntr_vaidya_seva.sql
-- (the 3,713-row 2027-01-01 portal export). The govschemes-d1-update GitHub
-- workflow runs both, in that order, when this change merges to main.
--
-- Idempotent / re-run safe: deleting an already-deleted AP version is a no-op,
-- the seed's source/crawl-log inserts are INSERT OR IGNORE with deterministic
-- ids, and the cleanups below only touch rows still carrying the defect. If the
-- seed step fails after this step, re-run the workflow — it converges.
--
-- Why replace at all: the repo seed already held all 3,713 AP rows (verified
-- identical, row-for-row, to the 2027-01-01 portal export, including M5.14
-- Medical management of Atrial Fibrillation, Rs 15,000), yet Scheme Search on
-- the owner's phone did not have M5.14 — live D1 (stewardmd-govschemes) does
-- not match the repo seed. Deleting every AP scheme_version and re-seeding
-- from the verified export makes live == repo, whatever state live was in.
-- Search joins all scheme_versions with no status filter, so the old AP
-- version must go first or every AP package would appear twice.

DELETE FROM packages
 WHERE scheme_version_id IN (
   SELECT id FROM scheme_versions WHERE scheme_id = 'ap-ntr-vaidya-seva'
 );

DELETE FROM scheme_versions WHERE scheme_id = 'ap-ntr-vaidya-seva';

-- Concatenated-price cleanup (all jurisdictions): package_amount >= Rs 1 crore
-- is never a real government package price in this data — it is several numbers
-- from one source field concatenated by an old parser (Telangana rows held
-- 23003800880010350 and displayed as Rs 23,00,38,00,88,00,10,350 on the
-- owner's phone, 2027-01-01). Zeroing makes the UI say "Amount not stated",
-- which is honest; the true Telangana prices still need a clean re-parse of
-- the source RTF and are NOT guessed here. Same guard for rider_amount.
-- Exact known concatenation, repaired before the generic zeroing below:
-- 23003800880010350 is "Routine Ward-2300 HDU-3800 ICU without
-- Ventilator-8800 ICU with Ventilator-10350" with the labels stripped,
-- verified verbatim on the official Telangana portal
-- (rajivaarogyasri.telangana.gov.in, Current Procedures) on 2027-01-01;
-- 183 medical rows share that exact tier string. package_amount becomes the
-- Routine Ward base and rate_tier carries the full breakdown, so the UI
-- shows Rs 2,300 with its tiers instead of an absurd number or no price.
-- Any OTHER absurd value has an unknown split and is zeroed, never guessed.
UPDATE packages
   SET package_amount = 2300,
       rate_tier = 'Routine Ward ₹2,300 · HDU ₹3,800 · ICU without Ventilator ₹8,800 · ICU with Ventilator ₹10,350'
 WHERE package_amount = 23003800880010350;

UPDATE packages SET package_amount = 0 WHERE package_amount >= 10000000;
UPDATE packages SET rider_amount = 0 WHERE rider_amount >= 10000000;

-- Placeholder cleanup (all jurisdictions): importers kept native "-"/"NA"
-- placeholders verbatim (e.g. Telangana icd_code = "-", which the detail screen
-- showed as a real ICD code). The source stated nothing, so store nothing;
-- the UI hides empty fields. No code is invented by this update.
UPDATE packages SET icd_code = ''
 WHERE lower(trim(icd_code)) IN ('-', '--', 'na', 'n/a', 'null', 'xxx');
UPDATE packages SET ichi_code = ''
 WHERE lower(trim(ichi_code)) IN ('-', '--', 'na', 'n/a', 'null', 'xxx');
UPDATE packages SET package_code = ''
 WHERE lower(trim(package_code)) IN ('-', '--', 'na', 'n/a', 'null', 'xxx');
UPDATE packages SET treatment_type = ''
 WHERE lower(trim(treatment_type)) IN ('-', '--', 'na', 'n/a', 'null', 'xxx');
UPDATE packages SET pre_investigation = ''
 WHERE lower(trim(pre_investigation)) IN ('-', '--', 'na', 'n/a', 'null', 'xxx');
UPDATE packages SET post_investigation = ''
 WHERE lower(trim(post_investigation)) IN ('-', '--', 'na', 'n/a', 'null', 'xxx');
