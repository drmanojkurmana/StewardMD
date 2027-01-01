-- StewardMD — Government Health Schemes: package <-> ICD code crosswalk.
-- 2027-01-01. Owner requirement: every scheme package shows ALL applicable
-- ICD codes, and ICD Search shows the scheme packages applicable to a code
-- (bidirectional). packages.icd_code is a single text column (often blank or
-- a placeholder), so the many-to-many truth lives in this table.
--
-- Apply: wrangler d1 execute stewardmd-govschemes --remote \
--          --file functions/db/govschemes_icd_crosswalk.sql
-- The govschemes-d1-update workflow runs this on merge. Idempotent: CREATE
-- IF NOT EXISTS + INSERT OR IGNORE, safe to re-run.
--
-- Population honesty: this file only migrates ICD codes the source itself
-- published in packages.icd_code (source='source_published',
-- confidence='published'), splitting multi-code fields on comma/semicolon.
-- Audit of the repo seeds on 2027-01-01: 28,755 package rows across the 13
-- data/govschemes/sql/*.sql seeds carry ZERO real ICD codes (Kerala's 2,206
-- rows all hold the placeholder 'XXX'; the rest are blank), and the AP
-- Dr. NTR Vaidya Seva export (3,713 rows) has no ICD column at all. Live-only
-- datasets (e.g. Telangana, whose source does publish an ICD column) migrate
-- whatever they actually hold. Packages with no published ICD code stay
-- unmapped here — name -> ICD mapping needs clinical review and is NOT
-- auto-guessed in this migration.

CREATE TABLE IF NOT EXISTS package_icd_codes (
  package_id  TEXT NOT NULL,
  icd_system  TEXT NOT NULL DEFAULT 'ICD-10',  -- ICD-10 | ICD-11 | source (non-ICD-shaped native code)
  icd_code    TEXT NOT NULL,                  -- stored upper-case, exactly as published otherwise
  source      TEXT NOT NULL DEFAULT 'source_published',
  confidence  TEXT NOT NULL DEFAULT 'published',  -- published | reviewed | proposed
  PRIMARY KEY (package_id, icd_system, icd_code)
);
CREATE INDEX IF NOT EXISTS idx_gs_pkg_icd_code ON package_icd_codes(icd_system, icd_code);
CREATE INDEX IF NOT EXISTS idx_gs_pkg_icd_pkg ON package_icd_codes(package_id);

-- Migrate source-published codes, splitting "E11.9, I10" / "E11.9; I10" style
-- multi-code fields. Placeholders ('-', 'NA', 'XXX', ...) never migrate.
WITH RECURSIVE split(package_id, rest, code) AS (
  SELECT id,
         replace(replace(icd_code, ';', ','), '/', ',') || ',',
         NULL
    FROM packages
   WHERE trim(coalesce(icd_code, '')) <> ''
  UNION ALL
  SELECT package_id,
         substr(rest, instr(rest, ',') + 1),
         upper(trim(substr(rest, 1, instr(rest, ',') - 1)))
    FROM split
   WHERE rest <> ''
)
INSERT OR IGNORE INTO package_icd_codes (package_id, icd_system, icd_code, source, confidence)
SELECT package_id,
       CASE WHEN code GLOB '[A-Z]*' THEN 'ICD-10' ELSE 'source' END,
       code,
       'source_published',
       'published'
  FROM split
 WHERE code IS NOT NULL
   AND length(code) >= 2
   AND lower(code) NOT IN ('-', '--', 'na', 'n/a', 'null', 'xxx');
